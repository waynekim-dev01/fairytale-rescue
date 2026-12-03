import Phaser from 'phaser';
import { config } from '../app/config';
import { events } from '../app/events';
import { playSfx } from '../audio/sfx';
import { COMMON_LINES, ENGINE_SFX } from '../content/required';
import { stageSpan } from '../logic/layout';
import { MashGauge } from '../logic/mash';
import { burst } from '../motion/particles';
import { theme } from '../ui/theme';
import type { InteractionPlugin, PlayContext, PluginFactory } from './types';

const GAUGE_DEPTH = 950;

/**
 * 연타 (기획안 4장 tap_mash, 6장 1-4 "연속 탭으로 버티기").
 * - 무대 아무 데나 빠르게 톡톡톡. 첫 톡부터 5초, 초당 3번 넘게 두드리는 동안 게이지가 차고 70%면 성공
 * - 못 채워도 실패가 아니다: 시간이 끝나면 부기가 "부기도 톡톡!" 하며 같이 두드려 채워 준다
 * - 두드릴 때 반응은 밝기 번쩍임 대신 작은 반짝이·게이지 말랑 (1초에 3번 넘게 번쩍이지 않기, CLAUDE.md)
 * 시간은 게임 시계(scene.time.now)로 잰다 — 화면이 버벅여도 실제 시간대로 간다.
 */
class TapMash implements InteractionPlugin {
  readonly capturesTaps = true;
  private gauge?: MashGauge;
  private readonly root: Phaser.GameObjects.Container;
  private readonly fill: Phaser.GameObjects.Rectangle;
  private done = false;
  private stopped = false;
  private readonly onUpdate = () => this.tick();
  private readonly span = stageSpan(
    config.bag.side,
    config.bag.width_px,
    config.screen.design_width,
  );

  constructor(private readonly ctx: PlayContext) {
    const { scene, layers } = ctx;
    const m = config.tap_mash;
    const bg = scene.add
      .rectangle(0, 0, m.gauge_w_px, m.gauge_h_px, 0xffffff, 0.95)
      .setStrokeStyle(8, theme.panelLine);
    this.fill = scene.add
      .rectangle(-m.gauge_w_px / 2, 0, 0, m.gauge_h_px - 16, theme.gauge)
      .setOrigin(0, 0.5);
    // 성공 기준(70%) 표시
    const markX = -m.gauge_w_px / 2 + m.gauge_w_px * m.success_fill;
    const mark = scene.add.rectangle(markX, 0, 8, m.gauge_h_px + 24, theme.gaugeMark);
    this.root = scene.add
      .container(this.span.cx, m.gauge_top_px, [bg, this.fill, mark])
      .setDepth(GAUGE_DEPTH)
      .setScale(0);
    layers.ui.add(this.root);
    scene.tweens.add({ targets: this.root, scale: 1, duration: 300, ease: 'Back.easeOut' });
    scene.events.on(Phaser.Scenes.Events.UPDATE, this.onUpdate);
  }

  onPointerDown(p: Phaser.Input.Pointer): void {
    if (this.stopped || this.done || !this.inStage(p)) return;
    const now = this.now();
    if (!this.gauge) this.gauge = new MashGauge(config.tap_mash, now);
    this.gauge.tap(now);
    playSfx(ENGINE_SFX.tap);
    this.ctx.meaningful();
    burst(this.ctx.scene, this.ctx.layers.ui, 'sparkle', p.x, p.y, 'few');
    this.ctx.scene.tweens.add({
      targets: this.root,
      scaleY: { from: 0.9, to: 1 },
      duration: 120,
      ease: 'Quad.easeOut',
    });
  }

  /** 무대 위 손짓은 이 조작이 받는다 (빈 곳 동그라미·장면 물체 반응 없음 — 반짝이가 반응) */
  onPointerUp(p: Phaser.Input.Pointer): boolean {
    return !this.stopped && this.inStage(p);
  }

  /** 힌트: 무대 가운데에서 손가락 끝(동그라미)이 톡톡톡 두드리는 시범 (기획안 4장). 밝기 번쩍임 아님 */
  hint(): boolean {
    if (this.stopped || this.done) return false;
    const { scene, layers } = this.ctx;
    const stageH = config.screen.design_height * (1 - config.screen.subtitle_band);
    const tip = scene.add
      .circle(this.span.cx, stageH * 0.55, config.ui.tap_ripple_px, 0xffffff, 0.9)
      .setStrokeStyle(8, theme.panelLine)
      .setDepth(GAUGE_DEPTH);
    layers.ui.add(tip);
    scene.tweens.add({
      targets: tip,
      scale: 0.75,
      duration: 160,
      yoyo: true,
      repeat: 5,
      ease: 'Quad.easeIn',
      onComplete: () => tip.destroy(),
    });
    return true;
  }

  stop(): void {
    this.stopped = true;
    this.ctx.scene.events.off(Phaser.Scenes.Events.UPDATE, this.onUpdate);
    this.ctx.scene.tweens.killTweensOf([this.root, this.fill]);
    this.root.destroy();
  }

  // ───────────── 안쪽 ─────────────

  private tick(): void {
    if (!this.gauge || this.done || this.stopped) return;
    const now = this.now();
    const f = this.gauge.update(now);
    this.setFill(f);
    if (this.gauge.succeeded()) void this.finish(false);
    else if (this.gauge.timeUp(now)) void this.help();
  }

  /** 부기가 같이 두드려 성공 기준까지 채운다 */
  private async help(): Promise<void> {
    this.done = true;
    const m = config.tap_mash;
    const speech = this.ctx.say(COMMON_LINES.mashHelp);
    const boogi = this.ctx.view.boogi;
    const home = { x: boogi.x, y: boogi.y };
    const near = {
      x: this.span.cx - m.gauge_w_px / 2 - config.actors.boogi_px,
      y: m.gauge_top_px + config.actors.boogi_px,
    };
    await this.tween(boogi, { ...near, duration: 450 });
    const from = this.gauge?.fill ?? 0;
    const state = { f: from };
    void this.tween(boogi, {
      y: near.y - 30,
      duration: 140,
      yoyo: true,
      repeat: Math.ceil((m.help_fill_sec * 1000) / 280),
    });
    await this.tween(state, {
      f: Math.max(from, m.success_fill),
      duration: m.help_fill_sec * 1000,
      onUpdate: () => this.setFill(state.f),
    });
    await speech;
    void this.tween(boogi, { ...home, duration: 500 });
    await this.finish(true);
  }

  private async finish(helped: boolean): Promise<void> {
    this.done = true;
    events.emit({ ev: 'mash', fill: Math.round((this.gauge?.fill ?? 0) * 100) / 100, helped });
    playSfx(ENGINE_SFX.win);
    burst(this.ctx.scene, this.ctx.layers.ui, 'sparkle', this.root.x, this.root.y, 'some');
    await this.tween(this.root, { scale: 1.12, duration: 160, yoyo: true });
    await this.tween(this.root, { alpha: 0, duration: 300 });
    if (this.stopped) return;
    this.ctx.finishStep(helped);
  }

  private setFill(f: number): void {
    const w = config.tap_mash.gauge_w_px;
    this.fill.setPosition(-w / 2 + 8, 0);
    this.fill.width = (w - 16) * Math.min(1, f);
  }

  private inStage(p: Phaser.Input.Pointer): boolean {
    return p.x >= this.span.x0 && p.x <= this.span.x1;
  }

  private now(): number {
    return this.ctx.scene.time.now / 1000;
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
}

export const tapMash: PluginFactory = (ctx) => new TapMash(ctx);
