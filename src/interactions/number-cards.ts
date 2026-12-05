import type Phaser from 'phaser';
import { config } from '../app/config';
import { events } from '../app/events';
import { voice } from '../app/voice';
import { playSfx } from '../audio/sfx';
import { COMMON_LINES, ENGINE_SFX } from '../content/required';
import { type CardVariant, findValidPick, isValidPick } from '../logic/cards';
import { cardXs, stageSpan } from '../logic/layout';
import { missionKey } from '../logic/mission';
import { gameRandom, pickIndex } from '../logic/rng';
import { burst } from '../motion/particles';
import { playOnce } from '../motion/presets';
import { progress, writeSave } from '../storage/save';
import { theme } from '../ui/theme';
import { ensureTexture, ripple } from '../ui/widgets';
import type { InteractionPlugin, PlayContext, PluginFactory } from './types';

/** 카드 깊이: 장면·그린 선·임시 라벨 위, 가방·자막 아래 */
const CARD_DEPTH = 950;

interface CardView {
  box: Phaser.GameObjects.Container;
  value: number;
  x: number;
  y: number;
}

/**
 * 숫자 카드 (기획안 4장 number_cards, 6장 1-4 "이어지는 숫자 세 장으로 방패").
 * - 카드를 톡 → 위로 들림(고름), 한 번 더 톡 → 내려놓음. pick장을 고르면 판정
 * - 맞으면(정답 조합 여러 개) 카드가 모여 반짝 → 단계 끝 (끝 연출 = 장면 JSON done_anim)
 * - 안 맞으면 "틀렸어" 없이 카드가 살짝 흔들리고 내려온다. 정해진 횟수(config)만큼 안 맞으면
 *   부기가 "같이 세어 볼까?" 하며 맞는 카드를 하나씩 짚어 준다 → 그대로 진행 ("틀려도 진행")
 * 장면 위를 덮는 조작이라, 그동안 장면 물체는 판정하지 않는다 (capturesTaps).
 *
 * 더하기(sum, 기획안 v0.18 1-5 "다섯 명 깨우기"): 고른 카드의 합만큼 사람(wake)이 깬다.
 * - 목표 수는 targets 중에서 (처음은 첫 번째, 다시 할 때는 바로 전과 다른 것). 목표보다 뒤의 사람은 숨긴다
 * - 모자라면 그 수만큼 깼다가 하품하며 다시 잠들고(less_line), 넘치면 카드가 통 튀어 돌아온다(more)
 * - 부기가 같이 세는 건 config sum_wrong_before_help번 안 맞은 뒤
 */
class NumberCards implements InteractionPlugin {
  readonly capturesTaps = true;
  private readonly values: number[];
  private readonly pick: number;
  private readonly variant: CardVariant;
  private readonly targetSum?: number;
  private readonly root: Phaser.GameObjects.Container;
  private readonly cards: CardView[] = [];
  private readonly chosen: number[] = [];
  private wrong = 0;
  private locked = false;
  private stopped = false;
  /** 도움 대사 (v0.15): 카드를 안 누른 시간, 이번 막힘에 말했나 */
  private readonly helpLine?: string;
  private idleMs = 0;
  private helpSaid = false;
  private readonly tick = (_t: number, dt: number) => this.watchIdle(dt);
  /** (sum) 합만큼 깨는 사람들 — 목표 수만큼만 */
  private readonly wake: { obj: string; awake: string; sleep: string }[] = [];

  constructor(private readonly ctx: PlayContext) {
    const use = ctx.use;
    this.values = Array.isArray(use.cards) ? use.cards.map(Number) : [];
    this.pick = typeof use.pick === 'number' ? use.pick : 3;
    this.variant = (use.variant as CardVariant | undefined) ?? 'run';
    this.targetSum = typeof use.target_sum === 'number' ? use.target_sum : undefined;
    this.helpLine = typeof use.help_line === 'string' ? use.help_line : undefined;
    if (Array.isArray(use.targets) && use.targets.length > 0)
      this.targetSum = this.pickTarget(use.targets);
    this.setupWake();
    const ask = this.lineFor(use.ask);
    if (ask) {
      voice.markGuide(ask); // 다시 듣기(귀)가 이 질문을 다시 말하게
      void ctx.say(ask, 3);
    }
    if (this.helpLine) ctx.scene.events.on('update', this.tick);

    const { scene, layers } = ctx;
    const c = config.number_cards;
    const span = stageSpan(config.bag.side, config.bag.width_px, config.screen.design_width);
    const stageH = config.screen.design_height * (1 - config.screen.subtitle_band);
    this.root = scene.add.container(0, 0).setDepth(CARD_DEPTH);
    layers.ui.add(this.root);
    // 장면을 살짝 가려서 카드에 눈이 가게 (장면 물체는 그동안 판정하지 않음)
    this.root.add(
      scene.add.rectangle(span.x0, 0, span.x1 - span.x0, stageH, theme.panel, 0.45).setOrigin(0),
    );
    const xs = cardXs(this.values.length, c.card_w_px, c.card_gap_px, span.x1 - span.x0);
    this.values.forEach((value, i) => {
      const x = span.x0 + (xs[i] ?? 0);
      const y = c.card_y_px;
      // 카드 그림 ui_card (그림 3차, 210:290 그대로)
      const bg = scene.add
        .image(0, 0, ensureTexture(scene, 'ui_card', c.card_w_px, c.card_h_px))
        .setDisplaySize(c.card_w_px, c.card_h_px);
      const num = scene.add
        .text(0, 0, String(value), {
          fontFamily: theme.font,
          fontSize: `${c.card_font_px}px`,
          color: theme.ink,
          fontStyle: 'bold',
        })
        .setOrigin(0.5);
      // 고른 카드 표시: 카드 그림 위 금색 테두리 (처음엔 안 보임)
      const ring = scene.add
        .rectangle(0, 0, c.card_w_px + 10, c.card_h_px + 10)
        .setStrokeStyle(12, 0xffb000)
        .setVisible(false);
      const box = scene.add.container(x, y, [bg, ring, num]).setScale(0);
      this.root.add(box);
      this.cards.push({ box, value, x, y });
      scene.tweens.add({
        targets: box,
        scale: 1,
        delay: i * 70,
        duration: 260,
        ease: 'Back.easeOut',
      });
    });
  }

  onPointerUp(p: Phaser.Input.Pointer): boolean {
    if (this.stopped) return false;
    const span = stageSpan(config.bag.side, config.bag.width_px, config.screen.design_width);
    if (p.x < span.x0 || p.x > span.x1) return false;
    const i = this.cardAt(p.x, p.y);
    if (i < 0 || this.locked) {
      ripple(this.ctx.scene, p.x, p.y, this.ctx.layers.ui);
      return true;
    }
    this.toggle(i);
    return true;
  }

  /** 맞는 카드 하나를 살짝 들썩 (힌트, 10단계에서 부름) — 1초에 한 번 이하 */
  hint(stage: 1 | 2 | 3): boolean {
    if (stage < 3 || this.locked) return false;
    const idx = findValidPick(this.values, this.variant, this.pick, this.targetSum);
    const first = idx?.find((i) => !this.chosen.includes(i)) ?? idx?.[0];
    const card = first === undefined ? undefined : this.cards[first];
    if (!card) return false;
    this.ctx.scene.tweens.add({
      targets: card.box,
      angle: { from: -6, to: 6 },
      duration: 250,
      yoyo: true,
      repeat: 1,
      onComplete: () => card.box.setAngle(0),
    });
    return true;
  }

  stop(): void {
    this.stopped = true;
    this.ctx.scene.events.off('update', this.tick);
    this.ctx.scene.tweens.killTweensOf(this.root);
    this.root.destroy();
  }

  // ───────────── 안쪽 ─────────────

  /** 터치 영역은 카드보다 넓게 (config touch.hit_scale) */
  private cardAt(x: number, y: number): number {
    const c = config.number_cards;
    const hw = (c.card_w_px * config.touch.hit_scale) / 2;
    const hh = (c.card_h_px * config.touch.hit_scale) / 2;
    let best = -1;
    let bestD = Number.POSITIVE_INFINITY;
    this.cards.forEach((card, i) => {
      const dx = Math.abs(x - card.box.x);
      const dy = Math.abs(y - card.box.y);
      if (dx <= hw && dy <= hh && dx < bestD) {
        best = i;
        bestD = dx;
      }
    });
    return best;
  }

  /** 카드를 helpLine 초 동안 안 누르면 도움 대사 한 번 (막힐 때마다, 연출 중엔 안 셈) */
  private watchIdle(dtMs: number): void {
    if (!this.helpLine || this.stopped || this.locked || this.helpSaid || this.ctx.isBusy()) return;
    this.idleMs += dtMs;
    if (this.idleMs < config.number_cards.help_line_sec * 1000) return;
    this.helpSaid = true;
    void this.ctx.say(this.helpLine, 4);
  }

  private toggle(i: number): void {
    this.idleMs = 0;
    this.helpSaid = false;
    playSfx(ENGINE_SFX.tap);
    const at = this.chosen.indexOf(i);
    if (at >= 0) {
      this.chosen.splice(at, 1);
      this.lift(i, false);
    } else {
      this.chosen.push(i);
      this.lift(i, true);
    }
    this.ctx.meaningful();
    if (this.chosen.length === this.pick) void this.judge();
  }

  private lift(i: number, up: boolean): void {
    const card = this.cards[i];
    if (!card) return;
    const ring = card.box.list[1] as Phaser.GameObjects.Rectangle;
    ring.setVisible(up);
    this.ctx.scene.tweens.add({
      targets: card.box,
      y: card.y - (up ? config.number_cards.lift_px : 0),
      duration: 160,
      ease: 'Quad.easeOut',
    });
  }

  private async judge(): Promise<void> {
    this.locked = true;
    const picked = this.chosen.map((i) => this.values[i] ?? 0);
    const right = isValidPick(picked, this.variant, this.pick, this.targetSum);
    events.emit({ ev: 'cards', picked, right, helped: false });
    if (right) {
      await this.complete(false);
      return;
    }
    // 틀렸다고 하지 않는다: 살짝 흔들고 내려온다 (더하기는 모자람·넘침이 화면에 보임)
    this.wrong++;
    const total = picked.reduce((a, b) => a + b, 0);
    if (this.variant === 'sum' && this.wake.length > 0 && this.targetSum !== undefined) {
      if (total < this.targetSum) await this.wakeAndSleep(total);
      else await this.bounceBack();
    } else {
      await Promise.all(this.chosen.map((i) => this.wobble(i)));
    }
    for (const i of this.chosen.splice(0)) this.lift(i, false);
    await this.wait(250);
    if (this.stopped) return;
    const helpAfter =
      this.variant === 'sum'
        ? config.number_cards.sum_wrong_before_help
        : config.number_cards.wrong_before_help;
    if (this.wrong >= helpAfter) await this.help();
    else this.locked = false;
  }

  // ───────────── 더하기 (sum, v0.18 1-5) ─────────────

  /** 목표 수 고르기: 처음은 첫 번째, 다시 할 때는 바로 전과 다른 것 (미션 셔플과 같은 저장 칸) */
  private pickTarget(targets: unknown[]): number {
    const list = targets.map(Number);
    const key = missionKey(this.ctx.story.id, this.ctx.stepId);
    const pr = progress();
    const last = pr.missions[key];
    const i = last === undefined ? 0 : pickIndex(list.length, last, gameRandom);
    pr.missions[key] = i;
    void writeSave();
    return list[i] ?? list[0] ?? 0;
  }

  /** 깨울 사람: 목표 수만큼 남기고, 그 뒤 사람은 숨긴다 (사람 수 = 목표 수) */
  private setupWake(): void {
    const use = this.ctx.use;
    if (!Array.isArray(use.wake) || this.targetSum === undefined) return;
    const view = this.ctx.view;
    use.wake.forEach((w, i) => {
      const it = w as { obj: string; awake: string };
      const data = view.objects.get(it.obj)?.data;
      if (!data || !('img' in data)) return;
      if (i < (this.targetSum ?? 0)) this.wake.push({ ...it, sleep: data.img });
      else view.setObjectVisible(it.obj, false);
    });
  }

  /** 목표 수에 맞는 대사 (ask·more는 "목표 수" → 대사) */
  private lineFor(map: unknown): string | undefined {
    if (!map || typeof map !== 'object' || this.targetSum === undefined) return undefined;
    const v = (map as Record<string, unknown>)[String(this.targetSum)];
    return typeof v === 'string' ? v : undefined;
  }

  /** 합이 모자람: 그 수만큼 깼다가(깬 그림) 하품하며 다시 잠듦 */
  private async wakeAndSleep(n: number): Promise<void> {
    const { scene, view } = this.ctx;
    const woke = this.wake.slice(0, n);
    for (const w of woke) {
      view.swapImage(w.obj, w.awake);
      const s = view.objects.get(w.obj)?.sprite;
      if (s) void playOnce(scene, s, 'pop', { overshoot: 1.12 });
    }
    await this.wait(config.number_cards.less_hold_sec * 1000);
    for (const w of woke) {
      view.swapImage(w.obj, w.sleep);
      const s = view.objects.get(w.obj)?.sprite;
      if (s) void playOnce(scene, s, 'squash', { amount: 0.12 });
    }
    // 다시 잠든 뒤에 "앗, 다시 잠들었어. 조금 모자랐나 봐!"
    const less = this.ctx.use.less_line;
    if (typeof less === 'string') await this.ctx.say(less);
  }

  /** 합이 넘침: 카드가 통 튀었다 내려옴 + "자는 사람은 다섯 명뿐이야!" */
  private async bounceBack(): Promise<void> {
    const more = this.lineFor(this.ctx.use.more);
    const say = more ? this.ctx.say(more) : Promise.resolve();
    await Promise.all(
      this.chosen.map((i) => {
        const card = this.cards[i];
        if (!card) return Promise.resolve();
        return this.tween(card.box, {
          y: card.y - config.number_cards.lift_px * 3,
          duration: 220,
          yoyo: true,
          ease: 'Quad.easeOut',
        });
      }),
    );
    await say;
  }

  /** 부기가 같이 센다: 맞는 카드를 하나씩 짚으며 들어 올린다 */
  private async help(): Promise<void> {
    const idx = findValidPick(this.values, this.variant, this.pick, this.targetSum) ?? [];
    const speech = this.ctx.say(COMMON_LINES.cardsHelp);
    const boogi = this.ctx.view.boogi;
    const home = { x: boogi.x, y: boogi.y };
    for (const i of idx) {
      const card = this.cards[i];
      if (!card || this.stopped) return;
      await this.tween(boogi, {
        x: card.x,
        y:
          card.y -
          config.number_cards.lift_px -
          config.number_cards.card_h_px / 2 -
          config.actors.boogi_px / 2,
        duration: 380,
      });
      this.chosen.push(i);
      this.lift(i, true);
      await this.wait(config.number_cards.help_step_sec * 1000 - 380);
    }
    await speech;
    if (this.stopped) return;
    events.emit({
      ev: 'cards',
      picked: idx.map((i) => this.values[i] ?? 0),
      right: true,
      helped: true,
    });
    void this.tween(boogi, { x: home.x, y: home.y, duration: 500 });
    await this.complete(true);
  }

  /** 맞춘 카드가 반짝이며 모이고, 카드판이 사라진 뒤 단계 끝 */
  private async complete(helped: boolean): Promise<void> {
    const { scene, layers } = this.ctx;
    const picked = this.chosen.map((i) => this.cards[i]).filter((c) => c !== undefined);
    playSfx(ENGINE_SFX.win);
    for (const c of picked) burst(scene, layers.ui, 'sparkle', c.box.x, c.box.y, 'few');
    const cx = picked.reduce((s, c) => s + c.box.x, 0) / Math.max(1, picked.length);
    await Promise.all(
      picked.map((c) =>
        this.tween(c.box, { x: cx, scale: 0.6, duration: 450, ease: 'Back.easeIn' }),
      ),
    );
    await this.tween(this.root, { alpha: 0, duration: 300 });
    if (this.stopped) return;
    this.ctx.finishStep(helped);
  }

  private wobble(i: number): Promise<void> {
    const card = this.cards[i];
    if (!card) return Promise.resolve();
    return this.tween(card.box, {
      angle: { from: -8, to: 8 },
      duration: 110,
      yoyo: true,
      repeat: 2,
    }).then(() => {
      card.box.setAngle(0);
    });
  }

  private tween(target: object, props: Record<string, unknown>): Promise<void> {
    return new Promise((resolve) => {
      if (this.stopped) {
        resolve();
        return;
      }
      this.ctx.scene.tweens.add({
        targets: target,
        ease: 'Sine.easeInOut',
        ...props,
        onComplete: () => resolve(),
        onStop: () => resolve(),
      });
    });
  }

  private wait(ms: number): Promise<void> {
    return new Promise((resolve) => {
      window.setTimeout(resolve, Math.max(0, ms));
    });
  }
}

export const numberCards: PluginFactory = (ctx) => new NumberCards(ctx);
