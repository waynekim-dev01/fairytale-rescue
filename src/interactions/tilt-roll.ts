import Phaser from 'phaser';
import { config } from '../app/config';
import { events } from '../app/events';
import { reachedGoal, rollSpeed, StrongLatch, screenTilt } from '../logic/tilt';
import { centerPivot, rebase } from '../motion/presets';
import type { InteractionPlugin, PlayContext, PluginFactory } from './types';

type Mode = 'wait' | 'sensor' | 'drag';

/**
 * 기울여 굴리기 (기획안 v0.18 1-3, 설계안 5-3절 ④).
 * - 기울기 센서(DeviceOrientation)로 공(ball, 장면 물체)이 가로 track 안을 굴러간다
 * - config tilt.sensor_wait_sec 동안 센서 신호가 안 오면(PC·센서 꺼짐) 끌어 굴리기로 바꾼다
 *   (그 장면에서 한 번 drag_line). 센서가 되면 끌기는 받지 않는다 (새 조작은 하나)
 * - 공이 goal 상자에 닿으면 답 "roll:<goal>"
 * - 너무 세게 기울이면 strong_anim 한 번 (답 아님) — 기울기가 돌아올 때까지 다시 안 나옴
 * 몸 동작이라 장면당 하나 (F8).
 */
class TiltRoll implements InteractionPlugin {
  private mode: Mode = 'wait';
  private tilt = 0;
  private baseline: number | null = null;
  private readonly latch = new StrongLatch(config.tilt);
  private readonly ball: string;
  private readonly goal: string;
  private readonly x0: number;
  private readonly x1: number;
  private readonly holder?: Phaser.GameObjects.Container;
  private readonly sprite?: Phaser.GameObjects.Image;
  private readonly radius: number;
  private grab?: { id: number; dx: number; moved: boolean };
  private waitTimer?: number;
  private reached = false;
  private stopped = false;
  private readonly onOrientation = (e: DeviceOrientationEvent) => this.orientation(e);
  private readonly onUpdate = (_t: number, delta: number) => this.update(delta / 1000);

  constructor(private readonly ctx: PlayContext) {
    const u = ctx.use;
    this.ball = String(u.ball ?? '');
    this.goal = String(u.goal ?? '');
    const track = (u.track ?? {}) as { x0?: number; x1?: number };
    this.x0 = track.x0 ?? 0;
    this.x1 = track.x1 ?? config.screen.design_width;
    const v = ctx.view.objects.get(this.ball);
    this.holder = v?.holder;
    this.sprite = v?.sprite;
    const o = v?.data;
    this.radius = o && o.role !== 'draw_target' ? Math.min(o.w, o.h) / 2 : 75;
    // 굴러가는 만큼 돌도록 그림 가운데를 축으로
    if (this.sprite) centerPivot(this.sprite);
    window.addEventListener('deviceorientation', this.onOrientation);
    ctx.scene.events.on(Phaser.Scenes.Events.UPDATE, this.onUpdate);
    this.waitTimer = window.setTimeout(() => {
      if (this.mode === 'wait' && !this.stopped) this.toDrag();
    }, config.tilt.sensor_wait_sec * 1000);
  }

  /** 끌어 굴리기 중에는 그리기처럼 탭·끌기를 구분한다 (공을 끈 손가락이 공 맨손 반응을 내지 않게) */
  get strokes(): boolean {
    return this.mode === 'drag';
  }

  onPointerDown(p: Phaser.Input.Pointer): void {
    if (this.mode !== 'drag' || this.stopped || this.reached || this.ctx.isBusy()) return;
    const c = this.ctx.view.centerOf(this.ball);
    if (!c || !this.holder?.visible) return;
    const r = this.radius * config.touch.hit_scale;
    if (Math.hypot(p.x - c.x, p.y - c.y) > r) return;
    this.grab = { id: p.id, dx: c.x - p.x, moved: false };
  }

  onPointerMove(p: Phaser.Input.Pointer): void {
    const g = this.grab;
    if (!g || g.id !== p.id || this.ctx.isBusy()) return;
    const c = this.ctx.view.centerOf(this.ball);
    if (!c) return;
    const dx = p.x + g.dx - c.x;
    if (Math.abs(dx) > 0.5) {
      if (!g.moved) this.ctx.meaningful();
      g.moved = true;
      this.rollBy(dx);
    }
  }

  onPointerUp(p: Phaser.Input.Pointer): boolean {
    const g = this.grab;
    if (!g || g.id !== p.id) return false;
    this.grab = undefined;
    return g.moved;
  }

  stop(): void {
    this.stopped = true;
    window.clearTimeout(this.waitTimer);
    window.removeEventListener('deviceorientation', this.onOrientation);
    this.ctx.scene.events.off(Phaser.Scenes.Events.UPDATE, this.onUpdate);
  }

  // ───────────── 안쪽 ─────────────

  private orientation(e: DeviceOrientationEvent): void {
    if (this.stopped || e.beta === null || e.gamma === null) return;
    const angle = screen.orientation?.angle ?? 0;
    const t = screenTilt(e.beta, e.gamma, angle);
    if (this.mode === 'wait') {
      this.mode = 'sensor';
      window.clearTimeout(this.waitTimer);
      events.emit({ ev: 'tilt', mode: 'sensor' });
    }
    if (this.mode !== 'sensor') return;
    if (this.baseline === null) this.baseline = t;
    this.tilt = t - this.baseline;
  }

  private toDrag(): void {
    this.mode = 'drag';
    events.emit({ ev: 'tilt', mode: 'drag' });
    const line = this.ctx.use.drag_line;
    if (typeof line === 'string') void this.ctx.say(line, 3);
  }

  private update(dt: number): void {
    if (this.stopped || this.reached || this.mode !== 'sensor' || this.ctx.isBusy()) return;
    if (this.latch.check(this.tilt)) {
      void this.strong();
      return;
    }
    const v = rollSpeed(this.tilt, config.tilt);
    if (v === 0) return;
    this.ctx.meaningful();
    this.rollBy(v * Math.min(dt, 0.1));
  }

  /** 너무 세게: 연출 한 번 (답 아님) */
  private async strong(): Promise<void> {
    events.emit({ ev: 'tilt', strong: true });
    this.ctx.meaningful();
    const anim = this.ctx.use.strong_anim;
    if (typeof anim === 'string') await this.ctx.runAnim(anim, this.ball);
  }

  /** 공을 가로로 dx만큼 (track 안에서), 굴러간 만큼 돌리고, 목표에 닿았나 본다 */
  private rollBy(dx: number): void {
    const h = this.holder;
    if (!h || this.reached) return;
    const c = this.ctx.view.centerOf(this.ball);
    if (!c) return;
    const nx = Phaser.Math.Clamp(c.x + dx, this.x0, this.x1);
    const step = nx - c.x;
    if (step === 0) return;
    h.x += step;
    rebase(h, { x: h.x });
    this.ctx.view.followLabel(this.ball);
    if (this.sprite) this.sprite.angle += Phaser.Math.RadToDeg(step / this.radius);
    this.checkGoal(nx);
  }

  private checkGoal(ballX: number): void {
    const g = this.ctx.view.boxOf(this.goal);
    const gc = this.ctx.view.centerOf(this.goal);
    const ball = this.ctx.view.boxOf(this.ball);
    if (!g || !gc || !ball || !this.ctx.view.objects.get(this.goal)?.holder?.visible) return;
    if (!reachedGoal(ballX, ball.w, gc.x, g.w)) return;
    this.reached = true;
    this.grab = undefined;
    void this.ctx.viaAnswer(`roll:${this.goal}`).then((solved) => {
      // 정답이 아니었으면(데이터가 다르면) 다시 굴릴 수 있게
      if (!solved && !this.stopped) this.reached = false;
    });
  }
}

export const tiltRoll: PluginFactory = (ctx) => new TiltRoll(ctx);
