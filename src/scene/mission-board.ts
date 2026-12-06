import type Phaser from 'phaser';
import { config } from '../app/config';
import { events } from '../app/events';
import { voice } from '../app/voice';
import { playSfx } from '../audio/sfx';
import type { Priority } from '../audio/voice-queue';
import { COMMON_LINES, ENGINE_SFX, numberPiece } from '../content/required';
import type { NumberMission } from '../content/schema/scene';
import type { InteractionPlugin } from '../interactions/types';
import { cardXs, stageSpan } from '../logic/layout';
import { countTargets, type MissionQuestion, MissionTry, missionLayout } from '../logic/mission';
import { burst } from '../motion/particles';
import { playOnce } from '../motion/presets';
import { theme } from '../ui/theme';
import { ensureTexture, ripple } from '../ui/widgets';
import type { Layers } from './layers';
import type { SceneView } from './scene-view';

const BOARD_DEPTH = 950;

export interface MissionHost {
  scene: Phaser.Scene;
  layers: Layers;
  view: SceneView;
  say(ref: string, priority: Priority): Promise<unknown>;
}

interface Spot {
  obj: Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Transform;
  x: number;
  y: number;
}

/**
 * 학습 미션 판 (지시서 "숫자 돌 1~9. 틀려도 진행되고 부기가 같이 센다", 기획안 7장).
 * - 물건을 보여 주고(덧셈은 두 무리, 뺄셈은 앞쪽 몇 개를 흐리게) 미션 대사로 묻는다
 * - 숫자 돌을 톡: 맞으면 반짝 + 답 숫자의 정답 대사. 틀리면 "틀렸어" 없이 돌이 살짝 흔들리고,
 *   부기가 "같이 세어 볼까?" 하며 물건을 하나씩 짚어(숫자가 뜨고 "하나, 둘…" 숫자 조각을 말함)
 *   센 뒤 맞는 돌을 반짝 → 그대로 진행
 * - 문제(물건 수·묻는 대사)는 부르는 쪽이 고른 것 (미션 셔플, logic/mission.ts pickQuestion)
 * - 물건을 눌러도 작은 반응만 (숫자 돌만 판정)
 * 장면 위를 덮는 판이라, 그동안 장면 물체는 판정하지 않는다 (capturesTaps).
 */
export class MissionBoard implements InteractionPlugin {
  readonly capturesTaps = true;
  private readonly root: Phaser.GameObjects.Container;
  private readonly items: Spot[] = [];
  private readonly stones: (Spot & { n: number })[] = [];
  private readonly judge: MissionTry;
  private locked = false;
  private stopped = false;
  private readonly span = stageSpan(
    config.bag.side,
    config.bag.width_px,
    config.screen.design_width,
  );

  constructor(
    private readonly host: MissionHost,
    private readonly m: NumberMission,
    private readonly q: MissionQuestion,
    private readonly done: () => void,
  ) {
    const { scene, layers } = host;
    const c = config.mission;
    this.judge = new MissionTry(q.answer, c.wrong_before_count_together);
    const stageH = config.screen.design_height * (1 - config.screen.subtitle_band);
    this.root = scene.add.container(0, 0).setDepth(BOARD_DEPTH);
    layers.ui.add(this.root);
    this.root.add(
      scene.add
        .rectangle(this.span.x0, 0, this.span.x1 - this.span.x0, stageH, theme.panel, 0.4)
        .setOrigin(0),
    );

    // 물건: 무리마다 가로로, 무리 사이는 더 띄움
    const { groups, faded } = missionLayout(q);
    const step = c.item_px + c.item_gap_px;
    const total = groups.reduce((s, n) => s + n, 0);
    const width = total * step - c.item_gap_px + (groups.length - 1) * c.group_gap_px;
    let x = this.span.cx - width / 2 + c.item_px / 2;
    let k = 0;
    const key = ensureTexture(scene, m.item, c.item_px, c.item_px);
    groups.forEach((n, g) => {
      for (let i = 0; i < n; i++) {
        const img = scene.add.image(x, c.items_y_px, key).setDisplaySize(c.item_px, c.item_px);
        const sx = img.scaleX;
        img.setScale(0).setAlpha(k < faded ? c.faded_alpha : 1);
        this.root.add(img);
        this.items.push({ obj: img, x, y: c.items_y_px });
        scene.tweens.add({
          targets: img,
          scale: sx,
          delay: k * 120,
          duration: 280,
          ease: 'Back.easeOut',
        });
        x += step;
        k++;
      }
      if (g < groups.length - 1) x += c.group_gap_px;
    });

    // 숫자 돌 1~9
    const n = c.stone_max - c.stone_min + 1;
    const xs = cardXs(n, c.stone_px, c.stone_gap_px, this.span.x1 - this.span.x0);
    for (let i = 0; i < n; i++) {
      const value = c.stone_min + i;
      const sxp = this.span.x0 + (xs[i] ?? 0);
      const bg = scene.add
        .circle(0, 0, c.stone_px / 2, theme.stone)
        .setStrokeStyle(8, theme.stoneLine);
      const label = scene.add
        .text(0, 0, String(value), {
          fontFamily: theme.font,
          fontSize: `${c.stone_font_px}px`,
          color: theme.ink,
          fontStyle: 'bold',
        })
        .setOrigin(0.5);
      const stone = scene.add.container(sxp, c.stones_y_px, [bg, label]);
      this.root.add(stone);
      this.stones.push({ obj: stone, x: sxp, y: c.stones_y_px, n: value });
    }
    voice.markGuide(q.line); // 다시 듣기(귀)가 미션 질문을 다시 말하게
    void host.say(q.line, 1);
  }

  onPointerUp(p: Phaser.Input.Pointer): boolean {
    if (this.stopped) return false;
    if (p.x < this.span.x0 || p.x > this.span.x1) return false;
    const stone = this.hit(this.stones, p, config.mission.stone_px);
    if (stone && !this.locked) {
      void this.pick(stone);
      return true;
    }
    const item = this.hit(this.items, p, config.mission.item_px);
    if (item) void playOnce(this.host.scene, item.obj, 'pop');
    else ripple(this.host.scene, p.x, p.y, this.host.layers.ui);
    return true;
  }

  stop(): void {
    this.stopped = true;
    this.root.destroy();
  }

  // ───────────── 안쪽 ─────────────

  private hit<T extends Spot>(list: T[], p: Phaser.Input.Pointer, size: number): T | undefined {
    const r = (size * config.touch.hit_scale) / 2;
    return list.find((s) => Math.abs(p.x - s.x) <= r && Math.abs(p.y - s.y) <= r);
  }

  private async pick(stone: Spot & { n: number }): Promise<void> {
    playSfx(ENGINE_SFX.tap);
    const result = this.judge.pick(stone.n);
    events.emit({ ev: 'mission', id: this.m.id, picked: stone.n, right: result === 'right' });
    const { scene, layers } = this.host;
    if (result === 'right') {
      this.locked = true;
      playSfx(ENGINE_SFX.win);
      burst(scene, layers.ui, 'sparkle', stone.x, stone.y, 'some');
      void playOnce(scene, stone.obj, 'pop');
      for (const it of this.items) void playOnce(scene, it.obj, 'pop');
      const right = this.m.right[String(this.q.answer)];
      if (right) await this.host.say(right, 1);
      return this.finish();
    }
    // 틀렸다고 하지 않는다: 돌이 살짝 흔들림
    void playOnce(scene, stone.obj, 'sway');
    if (result === 'try_again') return;
    this.locked = true;
    await this.countTogether();
  }

  /** 부기와 같이 세기: "같이 세어 볼까?" 뒤 물건을 하나씩 짚으며 숫자를 띄우고 말하고, 맞는 돌을 반짝 */
  private async countTogether(): Promise<void> {
    const { scene, layers, view } = this.host;
    await this.host.say(COMMON_LINES.countStart, 1);
    if (this.stopped) return;
    const boogi = view.boogi;
    const home = { x: boogi.x, y: boogi.y };
    const stepMs = config.mission.count_step_sec * 1000;
    let count = 0;
    for (const i of countTargets(this.q)) {
      const it = this.items[i];
      if (!it || this.stopped) return;
      count++;
      void this.tween(boogi, {
        x: it.x,
        y: it.y - config.mission.item_px / 2 - config.actors.boogi_px / 2,
        duration: Math.min(300, stepMs * 0.5),
      });
      void playOnce(scene, it.obj, 'pop');
      const num = scene.add
        .text(it.x, it.y - config.mission.item_px * 0.75, String(count), {
          fontFamily: theme.font,
          fontSize: `${config.mission.stone_font_px * 0.8}px`,
          color: theme.ink,
          fontStyle: 'bold',
          stroke: '#ffffff',
          strokeThickness: 10,
        })
        .setOrigin(0.5);
      this.root.add(num);
      // 숫자 조각("하나", "둘" …)이 세는 간격보다 길면 다 말할 때까지 기다린다
      await Promise.all([this.host.say(numberPiece(count), 1), this.wait(stepMs)]);
    }
    const right = this.stones.find((s) => s.n === this.judge.answer);
    if (right && !this.stopped) {
      burst(scene, layers.ui, 'sparkle', right.x, right.y, 'some');
      void playOnce(scene, right.obj, 'pop');
    }
    void this.tween(boogi, { ...home, duration: 500 });
    await this.wait(400);
    this.finish();
  }

  private finish(): void {
    if (this.stopped) return;
    this.done();
  }

  private tween(target: object, props: Record<string, unknown>): Promise<void> {
    return new Promise((resolve) => {
      if (this.stopped) {
        resolve();
        return;
      }
      this.host.scene.tweens.add({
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
      window.setTimeout(resolve, ms);
    });
  }
}
