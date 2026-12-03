import type Phaser from 'phaser';
import { config } from '../app/config';
import { content } from '../app/content';
import { events } from '../app/events';
import { voice } from '../app/voice';
import type { Priority } from '../audio/voice-queue';
import { COMMON_LINES } from '../content/required';
import type { Answer, Scene, Step } from '../content/schema/scene';
import type { Cue } from '../cues/catalog';
import { runCues } from '../cues/runner';
import { PLUGINS } from '../interactions/index';
import type { InteractionPlugin, PlayContext } from '../interactions/types';
import { Bag } from '../logic/bag';
import { isTap } from '../logic/gestures';
import { judgeDraw, judgeUse, solves } from '../logic/judge';
import { bagStrip } from '../logic/layout';
import { burst } from '../motion/particles';
import { playOnce } from '../motion/presets';
import { ripple } from '../ui/widgets';
import type { Layers } from './layers';
import type { SceneView } from './scene-view';
import type { StillAlive } from './still-alive';

/** 누르고 있는 손가락 하나 (탭·그리기 구분용) */
interface Press {
  x: number;
  y: number;
  maxMove: number;
  inBag: boolean;
}

interface ActiveStep {
  id: string;
  data: Step;
  plugins: InteractionPlugin[];
  toolUse: boolean;
  combine: boolean;
  resolve: () => void;
}

/**
 * 장면 진행자 (설계안 4·5절): 터치를 받아 가방·냄비·판정·연출로 잇는다.
 * 장면 내용은 모르고, 장면 JSON과 조작 플러그인을 통해서만 움직인다.
 * - 연출 중(busy)에는 판정하지 않고 작은 반응(말랑·동그라미)만 한다 — 모든 입력에 반응.
 * - 정답·숨은 정답이 나오면 그 대상 자리를 기억해 두고(색이 그 자리에서 번짐), 단계를 끝낸다.
 */
export class PlayController {
  readonly bag: Bag;
  private busy = 0;
  private readonly bareCount = new Map<string, number>();
  private active: ActiveStep | null = null;
  private readonly presses = new Map<number, Press>();
  /** 색이 번지기 시작할 자리 (마지막으로 장면을 푼 대상) */
  lastOrigin?: { x: number; y: number };
  /** 장면을 푼 답 (기록용) */
  solvedBy?: string;
  /** 의미 있는 입력이 있을 때 (10단계 힌트 시계가 받음) */
  onMeaningful: () => void = () => {};
  /** 아직 없는 조작만 있는 단계를 넘기는 임시 버튼 (화면이 넣어 줌) */
  tempNext: (label: string) => Promise<void> = async () => {};

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly story: Scene,
    private readonly view: SceneView,
    private readonly layers: Layers,
    private readonly still: StillAlive,
  ) {
    this.bag = new Bag(story, config.pot.capacity);
    view.onObjectTap = (id, p) => this.onObjectTap(id, p);
    view.onToolTap = (id, p) => this.onToolTap(id, p);
    view.onPotTap = (p) => this.onPotTap(p);
    view.onBoogiTap = (p) => this.onBoogiTap(p);
    scene.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      const strip = bagStrip(config.bag.side, config.bag.width_px, config.screen.design_width);
      this.presses.set(p.id, {
        x: p.x,
        y: p.y,
        maxMove: 0,
        inBag: p.x >= strip.x0 && p.x <= strip.x1,
      });
      for (const pl of this.active?.plugins ?? []) pl.onPointerDown?.(p);
    });
    scene.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      const press = this.presses.get(p.id);
      if (!press || !p.isDown) return;
      press.maxMove = Math.max(press.maxMove, Math.hypot(p.x - press.x, p.y - press.y));
      const stroke = !this.wasTap(p);
      for (const pl of this.active?.plugins ?? []) pl.onPointerMove?.(p, stroke);
    });
    scene.input.on(
      'pointerup',
      (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
        const tap = this.wasTap(p);
        let handled = false;
        for (const pl of this.active?.plugins ?? []) handled = pl.onPointerUp?.(p, tap) || handled;
        if (!handled && over.length === 0 && tap) {
          ripple(scene, p.x, p.y, layers.ui);
          events.emit({
            ev: 'tap',
            x: Math.round(p.x),
            y: Math.round(p.y),
            hit: null,
            tool: this.bag.selected,
          });
        }
      },
    );
  }

  get isBusy(): boolean {
    return this.busy > 0;
  }

  get currentStep(): string | null {
    return this.active?.id ?? null;
  }

  /** 놀이 단계 하나 (flow의 play:<단계>). 끝나면 resolve */
  play(stepId: string): Promise<void> {
    const data = this.story.steps[stepId];
    if (!data) return Promise.resolve();
    return new Promise<void>((resolve) => {
      const step: ActiveStep = {
        id: stepId,
        data,
        plugins: [],
        toolUse: false,
        combine: false,
        resolve,
      };
      this.active = step;
      events.emit({ ev: 'step', step: stepId, state: 'start' });
      let canFinish = false;
      for (const use of data.interactions) {
        const entry = PLUGINS[use.type];
        if (entry === 'core') {
          if (use.type === 'tool_use') step.toolUse = true;
          if (use.type === 'combine') step.combine = true;
          canFinish = canFinish || data.until === 'answer';
        } else if (entry) {
          step.plugins.push(entry(this.contextFor(step, use)));
          canFinish = true;
        }
      }
      // 이 단계를 끝낼 조작이 아직 엔진에 없으면 (9단계 전 1-4 카드·연타) 임시 버튼으로 넘긴다
      if (!canFinish) {
        void this.tempNext(`놀이: ${stepId}`).then(() => this.finishStep(stepId));
      }
    });
  }

  /** 단계 끝: 끝 연출(done_anim)을 보여 준 뒤 다음으로 */
  private finishStep(stepId: string, helped = false): void {
    const step = this.active;
    if (!step || step.id !== stepId) return;
    this.active = null;
    for (const pl of step.plugins) pl.stop();
    this.bag.deselect();
    this.renderBag();
    events.emit({ ev: 'step', step: stepId, state: 'done', helped });
    const done = step.data.done_anim;
    if (done) void this.perform(done, undefined, 2).then(() => step.resolve());
    else step.resolve();
  }

  private contextFor(step: ActiveStep, use: PlayContext['use']): PlayContext {
    return {
      scene: this.scene,
      view: this.view,
      layers: this.layers,
      story: this.story,
      step: step.data,
      stepId: step.id,
      use,
      isBusy: () => this.isBusy,
      meaningful: () => this.onMeaningful(),
      drawAnswer: (target) => this.drawAnswer(step, target),
      finishStep: (helped) => this.finishStep(step.id, helped),
      runAnim: (anim, target) => this.perform(anim, target, 2),
      say: (ref) => voice.say(ref, 2),
    };
  }

  // ───────────── 터치 ─────────────

  /**
   * 탭인가 (그리기였으면 false).
   * 선을 긋는 조작이 없는 단계에서는 늘 탭이다 — 천천히 누르거나 손가락이 미끄러져도 반응한다.
   * 그리는 단계에서는 gestures.isTap 규칙 (가방 띠에서 누른 것은 늘 탭).
   */
  private wasTap(p: Phaser.Input.Pointer): boolean {
    const press = this.presses.get(p.id);
    if (!press || press.inBag) return true;
    if (!this.active?.plugins.some((pl) => pl.strokes)) return true;
    const moved = Math.max(press.maxMove, Math.hypot(p.x - press.x, p.y - press.y));
    const { tap_max_sec, tap_max_move_px, tap_quick_move_px } = config.touch;
    return isTap(p.getDuration() / 1000, moved, tap_max_sec, tap_max_move_px, tap_quick_move_px);
  }

  private onToolTap(id: string, p: Phaser.Input.Pointer): void {
    if (!this.wasTap(p)) return;
    const icon = this.view.toolIcon(id);
    if (this.isBusy || !this.active?.toolUse) {
      if (icon) void playOnce(this.scene, icon, 'squash');
      return;
    }
    this.bag.select(id);
    this.renderBag();
    this.onMeaningful();
    events.emit({ ev: 'tool_select', tool: this.bag.selected });
  }

  private onPotTap(p: Phaser.Input.Pointer): void {
    if (!this.wasTap(p)) return;
    void playOnce(this.scene, this.view.pot, 'squash');
    if (this.isBusy || !this.active?.combine) return;
    const r = this.bag.tapPot();
    this.renderBag();
    if (r.kind === 'empty') return;
    this.onMeaningful();
    if (r.kind === 'added') {
      events.emit({ ev: 'pot', result: 'added', tools: [r.tool] });
      burst(this.scene, this.layers.stage, 'sparkle', this.view.pot.x, this.view.pot.y, 'few');
    } else if (r.kind === 'returned') {
      events.emit({ ev: 'pot', result: 'returned', tools: r.returned });
    } else if (r.kind === 'pong') {
      events.emit({ ev: 'pot', result: 'pong', tools: r.returned });
      void this.busyWhile(voice.say(COMMON_LINES.potPong, 2));
    } else if (r.kind === 'made') {
      events.emit({ ev: 'pot', result: `made:${r.result}`, tools: r.used });
      void this.perform(r.anim, undefined, 2);
    }
  }

  private onBoogiTap(p: Phaser.Input.Pointer): void {
    if (!this.wasTap(p)) return;
    void playOnce(this.scene, this.view.boogiSprite, 'pop');
    events.emit({
      ev: 'tap',
      x: Math.round(p.x),
      y: Math.round(p.y),
      hit: 'boogi',
      tool: this.bag.selected,
    });
  }

  private onObjectTap(id: string, p: Phaser.Input.Pointer): void {
    if (!this.wasTap(p)) return;
    const v = this.view.objects.get(id);
    const o = v?.data;
    if (!o || !v?.sprite) return;
    events.emit({
      ev: 'tap',
      x: Math.round(p.x),
      y: Math.round(p.y),
      hit: id,
      tool: this.bag.selected,
    });
    // 숫자 카드·연타처럼 장면을 덮는 조작 중에는 그 조작이 손짓을 받는다
    if (this.active?.plugins.some((pl) => pl.capturesTaps)) return;
    if (this.isBusy) {
      void playOnce(this.scene, v.sprite, 'squash');
      return;
    }
    switch (o.role) {
      case 'target':
        if (this.active?.toolUse) void this.useOn(id);
        else void playOnce(this.scene, v.sprite, 'squash');
        return;
      case 'hide_spot': {
        const tool = this.bag.hiddenAt(id);
        if (!tool) {
          void playOnce(this.scene, v.sprite, 'squash');
          return;
        }
        this.bag.pickup(tool);
        this.onMeaningful();
        events.emit({ ev: 'pickup', tool, spot: id });
        void this.perform(content.fallbacks?.pickup ?? '', id, 2).then(() => this.renderBag());
        return;
      }
      case 'prank':
        void this.prank(id);
        return;
      default:
        if (o.role === 'deco' && o.anim) void this.perform(o.anim, id, 5);
        else void playOnce(this.scene, v.sprite, 'squash');
    }
  }

  /** 장난 포인트 (10단계에서 3번 제한이 더해진다) */
  protected async prank(id: string): Promise<void> {
    const o = this.view.objects.get(id)?.data;
    if (o?.role === 'prank') await this.perform(o.anim, id, 5, false);
  }

  /** 손에 든 도구(없으면 맨손)를 대상에 쓴다 */
  private async useOn(target: string): Promise<void> {
    const tool = this.bag.selected;
    const n = tool ? 0 : (this.bareCount.get(target) ?? 0) + 1;
    if (!tool) this.bareCount.set(target, n);
    const fb = content.fallbacks;
    if (!fb) return;
    const r = judgeUse(this.story, fb, tool, target, n, config.bag.bare_hand_bag_point_from);
    this.onMeaningful();
    if (config.bag.deselect_after_use) this.bag.deselect();
    this.renderBag();
    if (r.kind === 'answer') {
      events.emit({ ev: 'attempt', tool, target, result: r.answer.kind, answer: r.answer.id });
      await this.answer(r.answer, target);
    } else if (r.kind === 'bare') {
      events.emit({ ev: 'attempt', tool, target, result: 'bare_hand' });
      await this.perform(r.anim, target, 2);
      if (r.pointBag)
        await this.busyWhile(
          Promise.all([
            voice.say(COMMON_LINES.bag, 2),
            this.boogiLookAt(this.view.pot.x, this.view.pot.y - 400),
          ]),
        );
    } else {
      events.emit({ ev: 'attempt', tool, target, result: 'fallback' });
      await this.perform(r.anim, target, 2);
    }
  }

  /** 정답·숨은 정답이면 연출 뒤 단계를 끝내고, 엉뚱한 답이면 연출만 */
  private async answer(a: Answer, target?: string): Promise<void> {
    const step = this.active;
    const win = solves(a);
    await this.perform(a.anim, target, win ? 1 : 2);
    if (win && step?.data.until === 'answer') {
      const at = target
        ? this.view.centerOf(target)
        : a.via
          ? this.view.centerOf(a.via.slice(5))
          : undefined;
      this.lastOrigin = at;
      this.solvedBy = a.id;
      this.finishStep(step.id);
    }
  }

  private async drawAnswer(step: ActiveStep, drawTarget: string): Promise<boolean> {
    const a = judgeDraw(this.story, drawTarget);
    if (!a) return false;
    events.emit({ ev: 'attempt', tool: 'draw', target: drawTarget, result: a.kind, answer: a.id });
    this.onMeaningful();
    if (this.active !== step) return false;
    await this.answer(a, drawTarget);
    return solves(a);
  }

  // ───────────── 연출 ─────────────

  /** 연출 하나. 장면 JSON에 없으면 공통 반응(fallbacks.json)에서 찾는다 */
  perform(
    animId: string,
    target: string | undefined,
    priority: Priority,
    busy = true,
  ): Promise<void> {
    const cues: Cue[] | undefined = this.story.anims[animId] ?? content.fallbacks?.anims[animId];
    if (!cues) return Promise.resolve();
    const run = runCues(cues, {
      scene: this.scene,
      view: this.view,
      layers: this.layers,
      still: this.still,
      target,
      linePriority: priority,
      styleDrawing: (style) => {
        for (const pl of this.active?.plugins ?? []) pl.style?.(style);
      },
      giveTool: (id) => {
        this.bag.pickup(id);
        this.renderBag();
      },
      takeTool: (id) => {
        this.bag.take(id);
        this.renderBag();
      },
    });
    return busy ? this.busyWhile(run) : run;
  }

  private async busyWhile<T>(p: Promise<T>): Promise<T> {
    this.busy++;
    try {
      return await p;
    } finally {
      this.busy--;
    }
  }

  /** 부기가 한쪽을 쳐다보듯 기울며 살짝 다가갔다 돌아온다 */
  boogiLookAt(x: number, y: number): Promise<void> {
    const b = this.view.boogi;
    const dx = Math.sign(x - b.x) * 60;
    const dy = Math.sign(y - b.y) * 30;
    return new Promise((resolve) => {
      this.scene.tweens.add({
        targets: b,
        x: b.x + dx,
        y: b.y + dy,
        angle: Math.sign(dx) * 12,
        duration: 350,
        yoyo: true,
        hold: 500,
        ease: 'Sine.easeInOut',
        onComplete: () => {
          b.setAngle(0);
          resolve();
        },
      });
    });
  }

  renderBag(): void {
    this.view.renderBag(
      this.bag.layout(),
      this.bag.selected,
      this.bag.pot,
      this.bag.narrowed ?? undefined,
    );
  }
}
