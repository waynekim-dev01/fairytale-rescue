import Phaser from 'phaser';
import { config } from '../app/config';
import { events } from '../app/events';
import { playSfx } from '../audio/sfx';
import { ENGINE_SFX } from '../content/required';
import type { Pt } from '../logic/gestures';
import { stageSpan } from '../logic/layout';
import { type Anchor, offsetLine, type Stroke, StrokeBook, smooth } from '../logic/strokes';
import { burst } from '../motion/particles';
import { theme } from '../ui/theme';
import type { InteractionPlugin, PlayContext, PluginFactory } from './types';

/** 그린 선 깊이: 가방·라벨 아래, 장면 위 (ui 층이라 색 빠진 세상에서도 붓 색 그대로) */
const INK_DEPTH = 800;

/** 누르고 있는 손가락 하나 */
interface LivePress {
  raw: Pt[];
  downAtSec: number;
  stroke?: Stroke;
}

/**
 * 그려서 잇기 (기획안 4장 draw_connect). 손가락으로 그린 선이 그대로 다리가 된다.
 * - 0.3초 안에 떼면 탭, 끌면 그리기 (구분은 장면 진행자가 해서 알려 준다)
 * - 선의 처음과 끝이 양쪽 받침 영역(반지름 180px) 안이면 이어진 것. 1.5초 안에 이어 그리면 한 선
 * - 이어지면 장면의 답(via "draw:<받침>")을 판정 → 연출이 style_drawing으로 선을 무지개로 바꾼다
 * - 안 이어진 선은 3초 뒤 "툭" 떨어지며 반짝이 가루가 되어 사라진다 (낙서가 쌓이지 않게, 실패 아님)
 */
class DrawConnect implements InteractionPlugin {
  readonly strokes = true;
  private readonly book: StrokeBook;
  private readonly ink = new Map<number, Phaser.GameObjects.Graphics>();
  private readonly fades = new Map<number, Phaser.Time.TimerEvent>();
  private readonly live = new Map<number, LivePress>();
  /** 답이 되어 화면에 남길 선 (무지개 등) */
  private readonly kept = new Set<number>();
  private readonly styled = new Map<number, string>();
  /** 지금 판정·연출 중인 선 */
  private judging?: Stroke;
  private stopped = false;
  private readonly stageX0: number;
  private readonly stageX1: number;

  /** 힌트 1단계: 받침 점선·이름이 희미하게 나타남 (형 결정 2026-12-04) */
  onHintStage(stage: 1 | 2 | 3): void {
    if (stage >= 1) this.ctx.view.revealAnchors();
  }

  constructor(private readonly ctx: PlayContext) {
    const anchors: Anchor[] = [];
    for (const o of ctx.story.objects) {
      if (o.role === 'draw_target') anchors.push({ id: o.id, a: o.a, b: o.b });
    }
    const c = config.draw_connect;
    this.book = new StrokeBook(anchors, {
      radius: c.anchor_radius_px,
      joinGapSec: c.join_gap_sec,
      pointGap: c.point_gap_px,
    });
    const span = stageSpan(config.bag.side, config.bag.width_px, config.screen.design_width);
    const half = c.line_width_px / 2;
    this.stageX0 = span.x0 + half;
    this.stageX1 = span.x1 - half;
  }

  onPointerDown(p: Phaser.Input.Pointer): void {
    if (this.stopped || p.x < this.stageX0 || p.x > this.stageX1) return;
    this.live.set(p.id, { raw: [this.clamp(p)], downAtSec: p.downTime / 1000 });
  }

  onPointerMove(p: Phaser.Input.Pointer, stroke: boolean): void {
    const press = this.live.get(p.id);
    if (!press || this.stopped) return;
    const pt = this.clamp(p);
    if (press.stroke) {
      if (this.book.add(press.stroke, pt)) this.redraw(press.stroke);
      return;
    }
    press.raw.push(pt);
    if (stroke) this.redraw(this.ensureStroke(press));
  }

  onPointerUp(p: Phaser.Input.Pointer, tap: boolean): boolean {
    const press = this.live.get(p.id);
    this.live.delete(p.id);
    if (!press || this.stopped || tap) return false;
    const s = this.ensureStroke(press);
    this.book.add(s, this.clamp(p));
    this.redraw(s);
    const hit = this.book.end(s, p.upTime / 1000);
    this.ctx.meaningful();
    events.emit({ ev: 'draw', connected: hit, points: s.points.length });
    if (hit) void this.judge(s, hit);
    else this.scheduleFade(s);
    return true;
  }

  style(style: string): void {
    const s = this.judging;
    if (!s) return;
    this.styled.set(s.id, style);
    this.kept.add(s.id);
    this.redraw(s);
  }

  stop(): void {
    this.stopped = true;
    this.live.clear();
    for (const t of this.fades.values()) t.remove();
    this.fades.clear();
    if (this.judging) this.kept.add(this.judging.id);
    for (const s of [...this.book.strokes]) if (!this.kept.has(s.id)) this.dropAway(s);
  }

  // ───────────── 안쪽 ─────────────

  /** 그리기로 판정된 손가락: 선 장부에 올린다 (앞 선에 이어 붙을 수도) */
  private ensureStroke(press: LivePress): Stroke {
    if (press.stroke) return press.stroke;
    const [first, ...rest] = press.raw;
    const { stroke } = this.book.begin(first ?? { x: 0, y: 0 }, press.downAtSec);
    this.cancelFade(stroke);
    for (const q of rest) this.book.add(stroke, q);
    press.stroke = stroke;
    return stroke;
  }

  /** 이어진 선: 연출이 끝나기를 기다렸다가 판정 (연출 중 그린 정답도 놓치지 않게) */
  private async judge(s: Stroke, anchorId: string): Promise<void> {
    const deadline = this.ctx.scene.time.now + 15000;
    while (this.ctx.isBusy() && !this.stopped && this.ctx.scene.time.now < deadline) {
      await new Promise<void>((r) => this.ctx.scene.time.delayedCall(150, () => r()));
    }
    if (this.stopped || !this.ctx.scene.scene.isActive()) return;
    this.judging = s;
    const solved = await this.ctx.viaAnswer(`draw:${anchorId}`);
    if (solved) this.kept.add(s.id);
    else if (!this.kept.has(s.id)) this.scheduleFade(s);
    if (this.judging === s) this.judging = undefined;
  }

  private scheduleFade(s: Stroke): void {
    this.cancelFade(s);
    const t = this.ctx.scene.time.delayedCall(
      config.draw_connect.fade_unconnected_sec * 1000,
      () => {
        this.fades.delete(s.id);
        // 그새 이어 그리는 중이면 그대로 둔다
        if ([...this.live.values()].some((l) => l.stroke === s)) return;
        this.dropAway(s);
      },
    );
    this.fades.set(s.id, t);
  }

  private cancelFade(s: Stroke): void {
    this.fades.get(s.id)?.remove();
    this.fades.delete(s.id);
  }

  /** "툭" 떨어지며 반짝이 가루가 되어 사라짐 */
  private dropAway(s: Stroke): void {
    this.book.remove(s);
    const g = this.ink.get(s.id);
    this.ink.delete(s.id);
    if (!g) return;
    const { scene, layers } = this.ctx;
    const pts = s.points;
    const n = Math.min(4, pts.length);
    for (let i = 0; i < n; i++) {
      const q = pts[Math.floor(((i + 0.5) / n) * pts.length)];
      if (q) burst(scene, layers.ui, 'sparkle', q.x, q.y, 'few');
    }
    playSfx(ENGINE_SFX.drawDrop);
    const c = config.draw_connect;
    scene.tweens.add({
      targets: g,
      y: c.drop_px,
      alpha: 0,
      duration: c.drop_sec * 1000,
      ease: 'Quad.easeIn',
      onComplete: () => g.destroy(),
    });
  }

  private redraw(s: Stroke): void {
    let g = this.ink.get(s.id);
    if (!g) {
      g = this.ctx.scene.add.graphics().setDepth(INK_DEPTH);
      this.ctx.layers.ui.add(g);
      this.ink.set(s.id, g);
    }
    g.clear();
    const c = config.draw_connect;
    if (this.styled.get(s.id) === 'rainbow') {
      const line = smooth(s.points, 3);
      const band = c.rainbow_width_px / theme.rainbow.length;
      theme.rainbow.forEach((color, i) => {
        const d = (i - (theme.rainbow.length - 1) / 2) * band;
        polyline(g, offsetLine(line, d), band + 1, color);
      });
      return;
    }
    const line = smooth(s.points, 2);
    polyline(g, line, c.line_width_px, theme.brush);
  }

  private clamp(p: Phaser.Input.Pointer): Pt {
    return { x: Phaser.Math.Clamp(p.x, this.stageX0, this.stageX1), y: p.y };
  }
}

/** 굵은 선 (점마다 동그라미를 찍어 꺾인 곳도 둥글게) */
function polyline(g: Phaser.GameObjects.Graphics, pts: Pt[], width: number, color: number): void {
  const [first] = pts;
  if (!first) return;
  g.fillStyle(color, 1);
  for (const q of pts) g.fillCircle(q.x, q.y, width / 2);
  if (pts.length < 2) return;
  g.lineStyle(width, color, 1);
  g.beginPath();
  g.moveTo(first.x, first.y);
  for (const q of pts.slice(1)) g.lineTo(q.x, q.y);
  g.strokePath();
}

export const drawConnect: PluginFactory = (ctx) => new DrawConnect(ctx);
