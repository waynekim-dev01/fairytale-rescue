import Phaser from 'phaser';
import { config } from '../app/config';
import { content } from '../app/content';
import { events } from '../app/events';
import { voice } from '../app/voice';
import { playSfx } from '../audio/sfx';
import { SubtitleView } from '../audio/subtitle-view';
import { storyImageIds } from '../content/bundle';
import { ENGINE_SFX } from '../content/required';
import type { Story, StoryCue, StoryObject } from '../content/schema/story';
import { fitScale, hitRect } from '../logic/layout';
import { PARTICLE_KINDS, particleAssetId } from '../motion/catalog';
import { burst } from '../motion/particles';
import { playOnce, startLoop } from '../motion/presets';
import { tweenAsync } from '../motion/tween';
import { progress, writeSave } from '../storage/save';
import { theme } from '../ui/theme';
import { ensureTexture, ripple } from '../ui/widgets';
import { changeScreen } from './transition';

/** 이야기가 끝나면 갈 화면 */
export interface StoryNext {
  key: string;
  data?: object;
}

interface ObjView {
  data: StoryObject;
  holder: Phaser.GameObjects.Container;
  sprite: Phaser.GameObjects.Image;
}

/** 그림 층: 배경 → 어둠 아래 물체 → 어둠 → 어둠 위 물체 → 부기 → 빛 → 자막 */
const DEPTH = { bg: 0, objects: 100, dark: 200, above: 300, boogi: 400, flash: 500 } as const;

/**
 * 이야기 화면 (설계안 6-7절, PR-A2 — 프롤로그). 놀이 장면이 아니라 이야기 JSON의 단어를 차례로 실행한다.
 * - 대사는 끝날 때까지 기다리고, 화면을 탭하면 넘긴다 (나레이션 규칙과 같음)
 * - tap: 정한 물체를 누를 때까지 기다림, config story.tap_nudge_sec마다 살짝 들썩
 * - open: 물체를 반짝 빛으로 덮었다가 사라지게 하며 어둠도 걷음 (닫힌 분홍 책 → 배경의 펼친 책 —
 *   바로 바꾸면 색이 달라 티가 나서, 빛이 가장 밝을 때 바꾼다)
 * - 끝나면 "본 것"(progress.seen)에 적고 다음 화면(보통 지도)으로
 */
export class StoryScreen extends Phaser.Scene {
  private story!: Story;
  private next: StoryNext = { key: 'map' };
  private readonly objs = new Map<string, ObjView>();
  private boogi!: Phaser.GameObjects.Container;
  private dark!: Phaser.GameObjects.Rectangle;
  private fx!: Phaser.GameObjects.Layer;
  private waitingTap?: { id: string; done: () => void };
  /** 다음 칸이 "tap"인 대사(예: "이 책을 콕 눌러 볼래?")가 나오는 동안: 그 물체를 미리 누르면 바로 넘어감 */
  private armedTap?: string;
  private earlyTapped = false;
  /** 어둠 위 물체 뒤의 등불 빛 (어둠이 걷힐 때 같이 사라짐) */
  private readonly spots: Phaser.GameObjects.Graphics[] = [];
  private finished = false;
  private stopped = false;

  constructor() {
    super('story');
  }

  init(data: { storyId: string; next?: StoryNext }): void {
    const found = content.stories.find((s) => s.id === data.storyId);
    if (!found) throw new Error(`이야기 ${data.storyId}가 없어요`);
    this.story = found;
    this.next = data.next ?? { key: 'map', data: { chapterId: found.chapter } };
    this.objs.clear();
    this.waitingTap = undefined;
    this.armedTap = undefined;
    this.earlyTapped = false;
    this.spots.length = 0;
    this.finished = false;
    this.stopped = false;
  }

  preload(): void {
    const particles = PARTICLE_KINDS.map((k) => particleAssetId(k));
    for (const id of storyImageIds(this.story, particles)) {
      const a = content.assets.get(id);
      if (a?.kind === 'image' && !this.textures.exists(id)) this.load.image(id, a.url);
    }
  }

  create(): void {
    const { design_width: W, design_height: H } = config.screen;
    const s = this.story;
    this.add
      .image(0, 0, ensureTexture(this, s.background, W, H))
      .setOrigin(0)
      .setDisplaySize(W, H)
      .setDepth(DEPTH.bg);
    this.dark = this.add
      .rectangle(0, 0, W, H, theme.night, 1)
      .setOrigin(0)
      .setAlpha(0)
      .setDepth(DEPTH.dark);
    for (const o of s.objects) this.buildObject(o);

    const bs = config.actors.boogi_px;
    const boogiImg = this.add.image(0, 0, ensureTexture(this, 'char_boogi')).setDisplaySize(bs, bs);
    this.boogi = this.add
      .container(s.boogi.x, s.boogi.y, [boogiImg])
      .setDepth(DEPTH.boogi)
      .setVisible(false);
    this.fx = this.add.layer().setDepth(DEPTH.flash);

    voice.attach(new SubtitleView(this, 5000));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.stopped = true;
      voice.detach();
    });
    // 나레이션은 화면을 탭하면 넘긴다 (기획안 5장)
    this.input.on('pointerdown', () => voice.queue.skip());
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => this.onTap(p));

    events.emit({ ev: 'story_start', id: s.id });
    void this.run();
  }

  /** 시험·형이 끝까지 건너뛸 때 (지금은 시험 빌드의 손잡이만 씀) */
  finish(): void {
    if (this.finished) return;
    this.finished = true;
    const pr = progress();
    if (!pr.seen.includes(this.story.id)) pr.seen.push(this.story.id);
    void writeSave();
    events.emit({ ev: 'story_end', id: this.story.id });
    // 프롤로그 → 지도는 책장을 넘겨 (기획안 v0.19)
    changeScreen(this, this.next.key, this.next.data, 'page-forward');
  }

  // ───────────── 실행 ─────────────

  private async run(): Promise<void> {
    const pending: Promise<unknown>[] = [];
    const flow = this.story.flow;
    for (const [i, cue] of flow.entries()) {
      if (this.stopped || this.finished) return;
      const next = flow[i + 1];
      this.armedTap = cue.do === 'say' && next?.do === 'tap' ? next.obj : undefined;
      const job = this.exec(cue);
      if ('with_next' in cue && cue.with_next) pending.push(job);
      else await job;
    }
    await Promise.all(pending);
    if (!this.stopped) this.finish();
  }

  private async exec(cue: StoryCue): Promise<void> {
    switch (cue.do) {
      case 'say':
        await voice.say(cue.id, 3);
        return;
      case 'wait':
        await this.delay(config.anim.wait_sec[cue.len] * 1000);
        return;
      case 'dark':
        if (cue.on) this.dark.setAlpha(config.story.dark_alpha);
        else await this.lift(config.story.open_fade_sec);
        return;
      case 'fly_in':
        await this.flyIn(cue.from);
        return;
      case 'tap':
        await this.waitTap(cue.obj);
        return;
      case 'open':
        await this.open(cue.obj);
        return;
      case 'pass':
        await this.pass(cue.obj, cue.to);
        return;
      case 'show': {
        const v = this.objs.get(cue.obj);
        if (!v) return;
        v.holder.setVisible(true).setAlpha(0);
        await tweenAsync(this, this.fadeOf(v.holder, 1, 0.4));
        return;
      }
      case 'hide': {
        const v = this.objs.get(cue.obj);
        if (!v) return;
        await tweenAsync(this, this.fadeOf(v.holder, 0, 0.4));
        v.holder.setVisible(false);
        return;
      }
      case 'sfx':
        playSfx(cue.id);
        return;
      case 'particles': {
        const at = cue.at ? this.objs.get(cue.at)?.data : undefined;
        const { design_width: W, design_height: H } = config.screen;
        burst(this, this.fx, cue.kind, at?.x ?? W / 2, at?.y ?? H / 2, cue.amount);
        return;
      }
      case 'motion': {
        const v = this.objs.get(cue.obj);
        const { do: _d, obj: _o, preset, ...params } = cue;
        if (v) await playOnce(this, v.holder, preset, params as Record<string, number>);
        return;
      }
    }
  }

  // ───────────── 단어별 ─────────────

  private buildObject(o: StoryObject): void {
    const sprite = this.add.image(0, 0, ensureTexture(this, o.img, o.w, o.h));
    sprite.setScale(fitScale(sprite.width, sprite.height, o.w, o.h));
    if (o.silhouette) {
      // 마녀 그림을 새로 그리지 않고 짙은 보라 그림자로 (무섭지 않게 검정 대신)
      sprite.setTint(theme.shadow).setTintMode(Phaser.TintModes.FILL).setAlpha(0.85);
    }
    if (o.above_dark) {
      // 어두운 서재에서 이 물체만 등불을 받은 듯 — 뒤에 따뜻한 빛 (어둠과 같이 걷힘)
      const spot = this.add
        .graphics()
        .setPosition(o.x, o.y)
        .setDepth(DEPTH.above - 1);
      const r = Math.max(o.w, o.h) * 0.62;
      for (let i = 16; i >= 1; i--)
        spot.fillStyle(theme.lampLight, 0.028).fillCircle(0, 0, (r * i) / 16);
      this.spots.push(spot);
    }
    const holder = this.add
      .container(o.x, o.y, [sprite])
      .setDepth(o.above_dark ? DEPTH.above : DEPTH.objects)
      .setVisible(!o.hidden);
    if (o.alive) startLoop(this, holder, o.alive.preset, o.alive);
    this.objs.set(o.id, { data: o, holder, sprite });
  }

  private flyIn(from: { x: number; y: number }): Promise<void> {
    const home = { x: this.boogi.x, y: this.boogi.y };
    this.boogi.setPosition(from.x, from.y).setVisible(true);
    return tweenAsync(this, {
      targets: this.boogi,
      x: home.x,
      y: home.y,
      duration: 1100,
      ease: 'Sine.easeOut',
    }).then(() => {
      if (!this.stopped) startLoop(this, this.boogi, 'bob', { amp_px: 8 });
    });
  }

  /** 그 물체를 누를 때까지. 안 누르면 config 간격마다 살짝 들썩 (밝기 번쩍임 아님) */
  private waitTap(id: string): Promise<void> {
    const v = this.objs.get(id);
    this.armedTap = undefined;
    if (!v || this.earlyTapped) {
      this.earlyTapped = false;
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      const timer = this.time.addEvent({
        delay: config.story.tap_nudge_sec * 1000,
        loop: true,
        callback: () => void playOnce(this, v.holder, 'pop', { overshoot: 1.12 }),
      });
      this.waitingTap = {
        id,
        done: () => {
          timer.remove();
          this.waitingTap = undefined;
          resolve();
        },
      };
    });
  }

  private onTap(p: Phaser.Input.Pointer): void {
    const id = this.waitingTap?.id ?? this.armedTap;
    const v = id ? this.objs.get(id) : undefined;
    if (id && v && this.hits(v, p)) {
      playSfx(ENGINE_SFX.tap);
      events.emit({ ev: 'tap_go', target: id });
      void playOnce(this, v.holder, 'pop', { overshoot: 1.15 });
      if (this.waitingTap) this.waitingTap.done();
      else this.earlyTapped = true; // "콕 눌러 볼래?" 도중에 누름 → 대사는 위에서 넘겨졌고 바로 다음으로
      return;
    }
    // 그 밖의 물체를 누르면 통통 (모든 입력에 반응), 빈 곳은 동그라미
    for (const o of this.objs.values()) {
      if (o.holder.visible && this.hits(o, p)) {
        void playOnce(this, o.holder, 'pop', { overshoot: 1.08 });
        return;
      }
    }
    ripple(this, p.x, p.y);
  }

  /** 터치 영역은 그림보다 넓게 (config touch) */
  private hits(v: ObjView, p: Phaser.Input.Pointer): boolean {
    const { hit_scale, min_hit_px } = config.touch;
    const r = hitRect(v.data.w, v.data.h, 1, hit_scale, min_hit_px);
    return Math.abs(p.x - v.data.x) <= r.w / 2 && Math.abs(p.y - v.data.y) <= r.h / 2;
  }

  /**
   * 반짝 빛으로 덮었다가 사라짐: 빛이 차오르는 동안 물체가 커지며 흐려지고, 가장 밝을 때 숨긴 뒤
   * 빛과 어둠이 같이 걷힌다 → 배경의 펼친 책이 드러남
   */
  private async open(id: string): Promise<void> {
    const v = this.objs.get(id);
    if (!v) return;
    const { open_flash_sec: up, open_fade_sec: down } = config.story;
    const { x, y, w, h } = v.data;
    const glow = this.add.graphics().setPosition(x, y).setAlpha(0);
    const r = Math.max(w, h) * 0.75;
    for (let i = 20; i >= 1; i--) {
      glow.fillStyle(theme.glowLight, 0.07).fillCircle(0, 0, (r * i) / 20);
    }
    this.fx.add(glow);
    playSfx(ENGINE_SFX.win);
    burst(this, this.fx, 'sparkle', x, y, 'many');
    glow.setScale(0.4);
    await Promise.all([
      tweenAsync(this, {
        targets: glow,
        alpha: 1,
        scale: 1.3,
        duration: up * 1000,
        ease: 'Sine.easeOut',
      }),
      tweenAsync(this, {
        targets: v.holder,
        alpha: 0,
        scale: 1.08,
        duration: up * 1000,
        ease: 'Sine.easeIn',
      }),
    ]);
    v.holder.setVisible(false);
    burst(this, this.fx, 'sparkle', x, y, 'some');
    await Promise.all([tweenAsync(this, this.fadeOf(glow, 0, down)), this.lift(down)]);
    glow.destroy();
  }

  /** 어둠과 등불 빛을 같이 걷기 */
  private lift(sec: number): Promise<unknown> {
    return Promise.all([
      tweenAsync(this, this.fadeOf(this.dark, 0, sec)),
      ...this.spots.map((g) => tweenAsync(this, this.fadeOf(g, 0, sec))),
    ]);
  }

  /** 물체가 to까지 가로질러 간 뒤 숨음 (마녀 그림자) */
  private async pass(id: string, to: { x: number; y: number }): Promise<void> {
    const v = this.objs.get(id);
    if (!v) return;
    v.holder.setVisible(true).setAlpha(0);
    void tweenAsync(this, this.fadeOf(v.holder, 1, 0.3));
    await tweenAsync(this, {
      targets: v.holder,
      x: to.x,
      y: to.y,
      duration: config.story.pass_sec * 1000,
      ease: 'Sine.easeInOut',
    });
    v.holder.setVisible(false);
  }

  private fadeOf(
    target: object,
    alpha: number,
    sec: number,
  ): Phaser.Types.Tweens.TweenBuilderConfig {
    return { targets: target, alpha, duration: sec * 1000, ease: 'Sine.easeInOut' };
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => {
      this.time.delayedCall(ms, () => resolve());
    });
  }
}
