import type Phaser from 'phaser';
import { config } from '../app/config';
import { events } from '../app/events';
import { voice } from '../app/voice';
import { playSfx } from '../audio/sfx';
import { ENGINE_SFX } from '../content/required';
import { hitRect } from '../logic/layout';
import { playOnce } from '../motion/presets';
import type { InteractionPlugin, PlayContext, PluginFactory } from './types';

/**
 * 콕 누르기 (설계안 6-2절, PR-A2 — 1-4 초대장 건네기).
 * - 정한 물체(target)를 누르면 단계가 끝난다. 다른 곳을 누르면 평소 반응 그대로.
 * - line이 있으면 단계를 시작하며 그 대사를 한다 — 대사 도중에 눌러도 바로 넘어감 (초대장 "콕 눌러서 건네 볼래?")
 * - 안 누르고 있으면 config story.tap_nudge_sec마다 그 물체가 살짝 들썩 (밝기 번쩍임 아님).
 * - 몸 동작이 아니라 검사 F8에 안 센다.
 */
class TapGo implements InteractionPlugin {
  private readonly target: string;
  private readonly timer: Phaser.Time.TimerEvent;
  private done = false;

  constructor(private readonly ctx: PlayContext) {
    this.target = String(ctx.use.target ?? '');
    this.timer = ctx.scene.time.addEvent({
      delay: config.story.tap_nudge_sec * 1000,
      loop: true,
      callback: () => this.nudge(),
    });
    if (typeof ctx.use.line === 'string') void voice.say(ctx.use.line, 3);
  }

  onPointerUp(p: Phaser.Input.Pointer, tap: boolean): boolean {
    if (this.done || !tap || this.ctx.isBusy() || !this.hits(p)) return false;
    this.done = true;
    this.timer.remove();
    playSfx(ENGINE_SFX.tap);
    events.emit({ ev: 'tap_go', target: this.target });
    const v = this.ctx.view.objects.get(this.target);
    if (v?.holder) void playOnce(this.ctx.scene, v.holder, 'pop', { overshoot: 1.2 });
    this.ctx.finishStep();
    return true;
  }

  /** 힌트 시계(15·30·45초)에도 들썩 */
  hint(): boolean {
    this.nudge();
    return true;
  }

  stop(): void {
    this.done = true;
    this.timer.remove();
  }

  private nudge(): void {
    if (this.done || this.ctx.isBusy()) return;
    const v = this.ctx.view.objects.get(this.target);
    if (v?.holder?.visible) void playOnce(this.ctx.scene, v.holder, 'pop', { overshoot: 1.12 });
  }

  /** 터치 영역은 그림보다 넓게 (config touch) */
  private hits(p: Phaser.Input.Pointer): boolean {
    const v = this.ctx.view.objects.get(this.target);
    const o = v?.data;
    if (!o || o.role === 'draw_target' || !v?.holder?.visible) return false;
    const { hit_scale, min_hit_px } = config.touch;
    const r = hitRect(o.w, o.h, 1, hit_scale, min_hit_px);
    return Math.abs(p.x - o.x) <= r.w / 2 && Math.abs(p.y - o.y) <= r.h / 2;
  }
}

export const tapGo: PluginFactory = (ctx) => new TapGo(ctx);
