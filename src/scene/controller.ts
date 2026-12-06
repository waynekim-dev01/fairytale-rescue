import type Phaser from 'phaser';
import { config } from '../app/config';
import { content } from '../app/content';
import { events } from '../app/events';
import { voice } from '../app/voice';
import { playSfx } from '../audio/sfx';
import type { Priority } from '../audio/voice-queue';
import { BOOGI_TAP_LINES, COMMON_LINES, ENGINE_SFX } from '../content/required';
import { type Answer, isNumberMission, type Scene, type Step } from '../content/schema/scene';
import type { Cue } from '../cues/catalog';
import { runCues } from '../cues/runner';
import { PLUGINS } from '../interactions/index';
import type { InteractionPlugin, PlayContext } from '../interactions/types';
import { Bag, type PotResult } from '../logic/bag';
import { dropAction, hitName } from '../logic/drag';
import { isTap } from '../logic/gestures';
import { PrankCounter } from '../logic/hints';
import { judgeUse, judgeVia, solves, viaTarget } from '../logic/judge';
import { bagStrip } from '../logic/layout';
import { missionKey, pickChoice, pickQuestion } from '../logic/mission';
import { gameRandom, pickIndex } from '../logic/rng';
import { StepWatch } from '../logic/step-watch';
import { burst } from '../motion/particles';
import { playOnce } from '../motion/presets';
import { cutTweens, takeTurn, tweenAsync } from '../motion/tween';
import { progress, writeSave } from '../storage/save';
import { ripple } from '../ui/widgets';
import { ChoiceBoard } from './choice-board';
import { DemoHand } from './demo-hand';
import { HintDirector } from './hint-director';
import type { Layers } from './layers';
import { MissionBoard } from './mission-board';
import type { SceneView } from './scene-view';
import type { StillAlive } from './still-alive';
import { ToolDrag } from './tool-drag';

/** 누르고 있는 손가락 하나 (탭·그리기·끌기 구분용) */
interface Press {
  x: number;
  y: number;
  maxMove: number;
  inBag: boolean;
  /** 가방 도구에서 시작한 손가락이면 그 도구 (끌기 후보, v0.15) */
  toolId?: string;
  /** 끌기가 됐나 / 끌 수 없는 때라 탭으로만 볼 것인가 */
  drag?: boolean;
  noDrag?: boolean;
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
  /** 놀이 단계 밖에서 장면을 덮는 판 (학습 미션) */
  private overlay: InteractionPlugin | null = null;
  private readonly hints: HintDirector;
  private readonly pranks = new PrankCounter(config.prank.same_limit);
  /** 단서 물체를 누른 횟수 (PR-A2, 1-2 보라 리본) */
  private readonly clueTaps = new Map<string, number>();
  /** 좁힌 뒤 흐린 도구 안내를 했나 (장면마다 한 번) */
  private narrowTapSaid = false;
  /** 부기의 제자리 (힌트·도움 뒤 돌아올 곳) */
  private readonly boogiHome: { x: number; y: number };
  /** 끌어다 놓기 (기획안 v0.15 R6): 손가락을 따라오는 도구 그림과 지금 끄는 도구 */
  private readonly dragView: ToolDrag;
  private dragging: { id: string; pointer: number } | null = null;
  /** 장면 중 부기를 누른 횟수 (첫 번째 = 끝 그림, v0.15) / 바로 전 부기 누르기 대사 */
  private boogiTaps = 0;
  private lastBoogiLine = -1;
  /** 시범 손 (v0.15) */
  private readonly hand: DemoHand;
  /** 놀이 단계 지켜보기: 합치기·그리기 시범, 가만히 단서 (v0.15) */
  private watch: StepWatch | null = null;
  /**
   * 시간·횟수로 나오는 시범(합치기·그리기)과 가만히 단서(v0.18 고양이 12초마다)를 켤까 —
   * 브라우저 답 경로 시험은 끈다 (느린 시험 컴퓨터에서 누르는 순간과 겹치지 않게)
   */
  timedDemos = true;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly story: Scene,
    private readonly view: SceneView,
    private readonly layers: Layers,
    private readonly still: StillAlive,
  ) {
    this.bag = new Bag(story, config.pot.capacity);
    this.boogiHome = { x: view.boogi.x, y: view.boogi.y };
    this.dragView = new ToolDrag(scene, layers.ui);
    this.hand = new DemoHand(scene, layers.ui);
    view.redrawBag = () => this.renderBag();
    this.hints = new HintDirector({
      scene,
      view,
      story,
      bag: this.bag,
      isBusy: () => this.isBusy,
      plugins: () => this.plugins(),
      say: (ref, priority) => voice.say(ref, priority),
      boogiLookAt: (x, y) => this.boogiLookAt(x, y),
      boogiPoint: (x, y) => this.boogiPoint(x, y),
      renderBag: () => this.renderBag(),
      opHint: () => this.opHint(),
      tick: (dt) => this.tick(dt),
    });
    view.onObjectTap = (id, p) => this.onObjectTap(id, p);
    view.onToolTap = (id, p) => this.onToolTap(id, p);
    view.onPotTap = (p) => this.onPotTap(p);
    view.onBoogiTap = (p) => this.onBoogiTap(p);
    // 말하는 물체: 그 화자의 대사가 나오면 살짝 들썩 (PR-A2 — 1-4 마녀. 부기는 따로 안 움직임)
    const offLine = events.on((e) => {
      if (e.ev !== 'line' || !e.speaker) return;
      for (const v of this.view.objects.values()) {
        const o = v.data;
        if (o.role === 'target' && o.voice === e.speaker && v.holder?.visible)
          void playOnce(this.scene, v.holder, 'pop', { overshoot: config.story.talk_bounce });
      }
    });
    scene.events.once('shutdown', offLine);
    this.bindOutside();
    const onButton = (over: Phaser.GameObjects.GameObject[]) =>
      over.some((o) => o.getData('uiButton') === true);
    scene.input.on(
      'pointerdown',
      (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
        // 장면 버튼(다시 듣기·지도로)을 누른 손가락은 조작으로 치지 않는다
        if (onButton(over)) {
          this.presses.delete(p.id);
          return;
        }
        const strip = bagStrip(config.bag.side, config.bag.width_px, config.screen.design_width);
        const toolId = over.map((o) => o.getData('toolId') as string | undefined).find((t) => t);
        this.presses.set(p.id, {
          x: p.x,
          y: p.y,
          maxMove: 0,
          inBag: p.x >= strip.x0 && p.x <= strip.x1,
          toolId,
        });
        for (const pl of this.plugins()) pl.onPointerDown?.(p);
      },
    );
    scene.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      const press = this.presses.get(p.id);
      if (!press || !p.isDown) return;
      press.maxMove = Math.max(press.maxMove, Math.hypot(p.x - press.x, p.y - press.y));
      // 가방 도구에서 시작한 손가락이 움직이면 끌기 (v0.15) — 그리기 조작에는 넘기지 않는다
      if (press.toolId && !press.drag && !press.noDrag && press.maxMove > config.drag.start_px)
        this.startDrag(p, press, press.toolId);
      if (press.drag) {
        this.dragView.move(p.x, p.y);
        this.dragView.highlight(this.view.hitAt(p).image ?? null);
        return;
      }
      const stroke = !this.wasTap(p);
      for (const pl of this.plugins()) pl.onPointerMove?.(p, stroke);
    });
    scene.input.on(
      'pointerup',
      (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
        const press = this.presses.get(p.id);
        if (press?.drag) {
          this.presses.delete(p.id);
          this.drop(p);
          return;
        }
        if (!press || onButton(over)) return;
        const tap = this.wasTap(p);
        let handled = false;
        for (const pl of this.plugins()) handled = pl.onPointerUp?.(p, tap) || handled;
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

  private bindOutside(): void {
    // 끌던 손가락을 화면 밖에서 뗐을 때: 도구는 가방으로 (v0.15)
    this.scene.input.on('pointerupoutside', (p: Phaser.Input.Pointer) => {
      const press = this.presses.get(p.id);
      this.presses.delete(p.id);
      if (press?.drag) this.drop(p, true);
    });
  }

  get isBusy(): boolean {
    return this.busy > 0;
  }

  get currentStep(): string | null {
    return this.active?.id ?? null;
  }

  /** 지금 손짓을 받는 조작들 (놀이 단계의 플러그인 + 미션 판) */
  private plugins(): InteractionPlugin[] {
    const list = [...(this.active?.plugins ?? [])];
    if (this.overlay) list.push(this.overlay);
    return list;
  }

  /** 의미 있는 입력 (도구 고르기·쓰기·냄비·그리기·대상 누르기·줍기·카드·연타) → 힌트 시계 처음부터 */
  private meaningful(): void {
    this.hints.meaningful();
    this.watch?.meaningful();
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
      this.hints.start(data, step.toolUse);
      this.watch = this.makeWatch(step);
      // 이 단계를 끝낼 조작이 엔진에 없으면 (check-content가 막지만 혹시라도) 멈추지 않고 넘어간다
      if (!canFinish) {
        console.warn(`단계 ${stepId}: 끝낼 조작이 없어서 넘어가요`);
        this.finishStep(stepId);
      }
    });
  }

  /** 단계 끝: 끝 연출(done_anim)을 보여 준 뒤 다음으로 */
  private finishStep(stepId: string, helped = false): void {
    const step = this.active;
    if (!step || step.id !== stepId) return;
    this.active = null;
    this.watch = null;
    this.hints.stop();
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
      meaningful: () => this.meaningful(),
      viaAnswer: (via) => this.viaAnswer(step, via),
      finishStep: (helped) => this.finishStep(step.id, helped),
      runAnim: (anim, target) => this.perform(anim, target, 2),
      say: (ref, priority = 2) => voice.say(ref, priority),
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
    if (!this.plugins().some((pl) => pl.strokes)) return true;
    const moved = Math.max(press.maxMove, Math.hypot(p.x - press.x, p.y - press.y));
    const { tap_max_sec, tap_max_move_px, tap_quick_move_px } = config.touch;
    return isTap(p.getDuration() / 1000, moved, tap_max_sec, tap_max_move_px, tap_quick_move_px);
  }

  private onToolTap(id: string, p: Phaser.Input.Pointer): void {
    if (this.isDragPress(p) || !this.wasTap(p)) return;
    this.toolTapped(id);
  }

  /** 도구를 톡 (탭, 또는 끌다가 제자리에 놓음): 고르기 ↔ 내려놓기 */
  private toolTapped(id: string): void {
    const icon = this.view.toolIcon(id);
    if (this.isBusy || !this.active?.toolUse) {
      if (icon) void playOnce(this.scene, icon, 'squash');
      return;
    }
    // 3분 뒤 좁히기에서 흐려진 도구: 고르지 않고 말랑만.
    // 처음 한 번은 부기가 "지금은 반짝이는 두 개로 해보자!" + 남긴 두 도구가 반짝 (형 결정 2026-12-03)
    if (!this.bag.usable(id)) {
      if (icon) void playOnce(this.scene, icon, 'squash');
      if (!this.narrowTapSaid && this.bag.narrowed) {
        this.narrowTapSaid = true;
        events.emit({ ev: 'hint', stage: 'narrow_tap' });
        this.view.pulseTools([...this.bag.narrowed], config.hint.narrow_pulse_sec);
        void voice.say(COMMON_LINES.narrowTap, 2);
      }
      return;
    }
    this.bag.select(id);
    playSfx(ENGINE_SFX.tap);
    this.renderBag();
    this.bagTouched();
    this.meaningful();
    events.emit({ ev: 'tool_select', tool: this.bag.selected });
  }

  private onPotTap(p: Phaser.Input.Pointer): void {
    if (this.isDragPress(p) || !this.wasTap(p)) return;
    void playOnce(this.scene, this.view.pot, 'squash');
    if (this.isBusy || !this.active?.combine) return;
    this.potResult(this.bag.tapPot());
  }

  /** 냄비·합치기 결과 (탭으로 냄비, 끌어서 냄비, 끌어서 도구 위 — 모두 같은 결과) */
  private potResult(r: PotResult, via?: 'drag'): void {
    this.renderBag();
    if (r.kind === 'empty') return;
    this.meaningful();
    const tag = via ? { via } : {};
    if (r.kind === 'added') {
      playSfx(ENGINE_SFX.tap);
      events.emit({ ev: 'pot', result: 'added', tools: [r.tool], ...tag });
      burst(this.scene, this.layers.stage, 'sparkle', this.view.pot.x, this.view.pot.y, 'few');
    } else if (r.kind === 'returned') {
      events.emit({ ev: 'pot', result: 'returned', tools: r.returned, ...tag });
    } else if (r.kind === 'pong') {
      events.emit({ ev: 'pot', result: 'pong', tools: r.returned, ...tag });
      playSfx(ENGINE_SFX.pong);
      // 두 도구가 부딪혀 "퐁" (기획안 4장 combine)
      for (const id of r.returned) {
        const icon = this.view.toolIcon(id);
        if (icon) void playOnce(this.scene, icon, 'squash', { amount: 0.3 });
      }
      void this.busyWhile(voice.say(COMMON_LINES.potPong, 2));
    } else if (r.kind === 'made') {
      events.emit({ ev: 'pot', result: `made:${r.result}`, tools: r.used, ...tag });
      // 스스로 합쳤으면 합치기 시범은 필요 없다 (봤음으로 적음, v0.15)
      this.watch?.skip('combine_demo');
      this.markSeen('demo:combine');
      void this.perform(r.anim, undefined, 2);
    }
  }

  // ───────────── 끌어다 놓기 (기획안 v0.15 R6, 설계안 5-2절 ①) ─────────────

  /** 이 손가락이 도구를 끄는 중인가 (그러면 물체·도구·냄비의 탭 반응은 하지 않는다) */
  private isDragPress(p: Phaser.Input.Pointer): boolean {
    return this.presses.get(p.id)?.drag === true;
  }

  /**
   * 끌기 시작: 도구 쓰기 단계이고, 연출 중이 아니고, 쓸 수 있는 도구일 때만.
   * 안 되면 이 손가락은 탭으로만 본다 (도구를 누른 채 떼면 지금처럼 말랑·좁히기 안내).
   */
  private startDrag(p: Phaser.Input.Pointer, press: Press, id: string): void {
    const tool = this.story.tools.find((t) => t.id === id);
    if (
      this.dragging ||
      this.isBusy ||
      !this.active?.toolUse ||
      !tool ||
      !this.bag.has(id) ||
      !this.bag.usable(id)
    ) {
      press.noDrag = true;
      return;
    }
    press.drag = true;
    this.dragging = { id, pointer: p.id };
    this.view.setDragging(id);
    this.dragView.start(tool.icon, p.x, p.y);
    playSfx(ENGINE_SFX.tap);
    this.bagTouched();
    this.meaningful();
  }

  /** 끌던 도구를 놓음: 놓은 자리에 따라 쓰기·합치기·냄비·탭·가방으로 */
  private drop(p: Phaser.Input.Pointer, outside = false): void {
    const d = this.dragging;
    this.dragging = null;
    if (!d) return;
    const hit = outside ? ({ kind: 'none' } as const) : this.view.hitAt(p).hit;
    let a = dropAction(d.id, hit, this.active?.combine === true);
    // 그새 단계가 끝났거나 연출이 시작됐으면 가방으로 (판정하지 않음)
    if (this.isBusy || !this.active?.toolUse || !this.bag.has(d.id)) a = { kind: 'return' };
    events.emit({ ev: 'drag', tool: d.id, to: a.kind, on: hitName(hit) });
    const slot = this.view.slotOf(d.id);
    const back = () => {
      void this.dragView.returnTo(slot?.x ?? p.x, slot?.y ?? p.y).then(() => {
        this.view.setDragging(null);
      });
    };
    switch (a.kind) {
      case 'use': {
        const c = this.view.centerOf(a.target);
        void this.dragView.dropInto(p.x, c ? (p.y + c.y) / 2 : p.y);
        this.view.setDragging(null);
        void this.useOn(a.target, d.id, 'drag');
        return;
      }
      case 'combine': {
        const at = this.view.slotOf(a.with);
        const r = this.bag.combine(d.id, a.with);
        if (r.kind === 'made' && at) void this.dragView.dropInto(at.x, at.y);
        else back();
        this.view.setDragging(null);
        this.potResult(r, 'drag');
        return;
      }
      case 'pot': {
        void this.dragView.dropInto(this.view.pot.x, this.view.pot.y);
        this.view.setDragging(null);
        void playOnce(this.scene, this.view.pot, 'squash');
        this.potResult(this.bag.putInPot(d.id), 'drag');
        return;
      }
      case 'tap':
        back();
        this.toolTapped(d.id);
        return;
      default: {
        // 빈 곳: 가방으로 톡 (실패 아님 — 소리·대사 없음). 물체·냄비 위였으면 그게 말랑
        back();
        const bump =
          a.bump === 'pot'
            ? this.view.pot
            : a.bump
              ? this.view.objects.get(a.bump)?.sprite
              : undefined;
        if (bump) void playOnce(this.scene, bump, 'squash');
      }
    }
  }

  // ───────────── 처음 한 번 시범·조작 힌트 (기획안 v0.15, 설계안 5-2절 ③④) ─────────────

  private seen(key: string): boolean {
    return progress().seen.includes(key);
  }

  private markSeen(key: string): void {
    const pr = progress();
    if (pr.seen.includes(key)) return;
    pr.seen.push(key);
    void writeSave();
  }

  /** 이 놀이 단계에서 지켜볼 것: 아직 안 본 시범 (합치기는 합치기 단계, 그리기는 그리기 단계) */
  private makeWatch(step: ActiveStep): StepWatch {
    const d = this.story.demos;
    const c = config.demo;
    return new StepWatch(
      {
        combineAfterSec: c.combine_after_sec,
        drawAfterSec: c.draw_after_sec,
        drawAfterSilly: c.draw_after_silly,
        idleClueSec: config.clue.idle_sec[this.story.idle_clue?.wait ?? 'long'],
      },
      {
        combine:
          step.combine && d?.combine && !this.seen('demo:combine')
            ? { afterUsed: d.combine.after_used }
            : undefined,
        draw: !!d?.draw && step.plugins.some((pl) => pl.strokes) && !this.seen('demo:draw'),
        // 가만히 있으면 단서 (v0.15 R5, 1-4 용 배 꼬르륵) — 도구 쓰기 단계에서
        idleClue: step.toolUse && !!this.story.idle_clue,
      },
    );
  }

  /** 연출 중이 아닐 때 매 순간 (HintDirector가 부름): 시범·단서 시계 */
  private tick(dt: number): void {
    if (!this.watch || this.dragging) return;
    const e = this.watch.advance(dt);
    if (!e) return;
    if (e === 'combine_demo' || e === 'draw_demo') {
      if (!this.timedDemos) {
        this.watch.skip(e);
        return;
      }
      void this.timedDemo(e);
      return;
    }
    // 가만히 단서: 판정을 막지 않는 연출, 대사는 힌트처럼 기다렸다 나옴
    const anim = this.story.idle_clue?.anim;
    this.watch.shown('idle_clue');
    if (!anim || !this.timedDemos) return;
    events.emit({ ev: 'idle_clue', anim });
    void this.perform(anim, undefined, 4, false);
  }

  /** 흐름 칸 demo:<종류> — 지금은 가방 시범만 (처음 들어간 장면에서 한 번) */
  async demo(kind: string): Promise<void> {
    if (kind === 'bag') await this.demoBag();
    else if (kind === 'tilt') await this.demoAnim('tilt');
  }

  /** 연출 하나짜리 시범 (v0.18 demo:tilt): 처음 한 번만, 본 것으로 적음 */
  private async demoAnim(kind: 'tilt'): Promise<void> {
    const d = this.story.demos?.[kind];
    const key = `demo:${kind}`;
    if (!d || this.seen(key)) return;
    this.markSeen(key);
    events.emit({ ev: 'demo', kind, state: 'start' });
    await this.busyWhile(this.perform(d.anim, undefined, 3, false));
    events.emit({ ev: 'demo', kind, state: 'end' });
  }

  /**
   * 가방 시범: "잘 봐! 가방에서 하나 꺼내서…" → 손이 정답 아닌 도구를 끌어다 문제 물체에 놓음 →
   * 그 조합의 진짜 반응 → "이렇게 끌어다 놓는 거야. 이제 네 차례!". 아이 시도로 세지 않는다.
   */
  private async demoBag(): Promise<void> {
    const d = this.story.demos?.bag;
    const fb = content.fallbacks;
    if (!d || !fb || this.seen('demo:bag')) return;
    const tool = this.story.tools.find((t) => t.id === d.tool);
    const from = this.view.slotOf(d.tool);
    const to = this.view.centerOf(d.target);
    if (!tool || !from || !to) return;
    events.emit({ ev: 'demo', kind: 'bag', state: 'start' });
    await this.busyWhile(
      (async () => {
        await Promise.all([
          voice.say(COMMON_LINES.demoWatch, 3),
          this.hand.drag(from, to, tool.icon),
        ]);
        const r = judgeUse(
          this.story,
          fb,
          d.tool,
          d.target,
          0,
          config.bag.bare_hand_bag_point_from,
        );
        const anim = r.kind === 'answer' ? r.answer.anim : r.anim;
        await this.perform(anim, d.target, 2, true, d.tool);
        await voice.say(COMMON_LINES.demoTurn, 3);
      })(),
    );
    this.markSeen('demo:bag');
    events.emit({ ev: 'demo', kind: 'bag', state: 'end' });
  }

  /** 놀이 단계 안에서 시간·횟수로 나오는 시범 (합치기·그리기). 끝나면 힌트 시계 처음부터 */
  private async timedDemo(e: 'combine_demo' | 'draw_demo'): Promise<void> {
    const watch = this.watch;
    const kind = e === 'combine_demo' ? 'combine' : 'draw';
    watch?.shown(e);
    this.markSeen(`demo:${kind}`);
    events.emit({ ev: 'demo', kind, state: 'start' });
    if (e === 'combine_demo') await this.busyWhile(this.combineDemo());
    else {
      const anim = this.story.demos?.draw?.anim;
      if (anim) await this.perform(anim, undefined, 3);
    }
    events.emit({ ev: 'demo', kind, state: 'end' });
    if (this.watch === watch) {
      watch?.meaningful();
      this.hints.meaningful();
    }
  }

  /** 합치기 시범: 손이 가방 안에서 정답 아닌 두 도구를 겹쳐 "퐁" (조작은 배우고 정답은 안 들킴) */
  private async combineDemo(): Promise<void> {
    const d = this.story.demos?.combine;
    const tool = d ? this.story.tools.find((t) => t.id === d.tool) : undefined;
    const from = d ? this.view.slotOf(d.tool) : undefined;
    const onto = d ? this.view.slotOf(d.onto) : undefined;
    if (!d || !tool || !from || !onto) return;
    await voice.say(COMMON_LINES.combineTip, 3);
    await this.hand.drag(from, onto, tool.icon);
    playSfx(ENGINE_SFX.pong);
    for (const id of [d.tool, d.onto]) {
      const icon = this.view.toolIcon(id);
      if (icon) void playOnce(this.scene, icon, 'squash', { amount: 0.3 });
    }
    await voice.say(COMMON_LINES.combineTry, 3);
  }

  /**
   * 0단계 조작 힌트 (8초, 가방을 아직 안 집었을 때): "가방에서 하나 꺼내 볼래?" + 손가락이 가방을 톡톡,
   * 가방 도구가 모두 같이 들썩 (정답 도구만 움직이지 않음 — CLAUDE.md). 판정을 막지 않는다.
   */
  private opHint(): void {
    void this.hint4(COMMON_LINES.nudgeBag);
    const slots = this.bag
      .layout()
      .map((id) => (id ? this.view.slotOf(id) : undefined))
      .filter((p): p is { x: number; y: number } => p !== undefined);
    const first = slots[0];
    const last = slots[slots.length - 1];
    if (!first || !last) return;
    const strip = bagStrip(config.bag.side, config.bag.width_px, config.screen.design_width);
    const edge = config.bag.side === 'left' ? strip.x1 : strip.x0;
    void this.hand.tap({ x: edge + (first.x - edge) * 0.35, y: (first.y + last.y) / 2 }, 2);
    for (const id of this.bag.inBag) {
      const icon = this.view.toolIcon(id);
      if (icon) void playOnce(this.scene, icon, 'pop', { overshoot: 1.12 });
    }
  }

  private hint4(ref: string): Promise<unknown> {
    return voice.say(ref, 4);
  }

  /** 가방 도구를 집었다 (탭으로 고르기·끌기) — 8초 조작 힌트를 끈다 (v0.15) */
  private bagTouched(): void {
    this.hints.bagTouched();
  }

  /**
   * 부기 누르기 (기획안 v0.15): 놀이 단계에서 처음 누르면 끝 그림(목적지 대사 + 가리키기),
   * 두 번째부터는 부기 누르기 대사를 돌려 씀(바로 전 것 빼고, 장난 순위). 단계 밖에선 들썩만.
   * 힌트 시계는 건드리지 않는다 (부기 찌르기는 의미 있는 입력이 아님 — 기획안 4장).
   */
  private onBoogiTap(p: Phaser.Input.Pointer): void {
    if (this.isDragPress(p) || !this.wasTap(p)) return;
    void playOnce(this.scene, this.view.boogiSprite, 'pop');
    events.emit({
      ev: 'tap',
      x: Math.round(p.x),
      y: Math.round(p.y),
      hit: 'boogi',
      tool: this.bag.selected,
    });
    if (!this.active || this.plugins().some((pl) => pl.capturesTaps)) return;
    this.boogiTaps += 1;
    if (this.boogiTaps === 1 && this.active.toolUse && this.story.goal) {
      void this.goal(2);
      return;
    }
    const i = pickIndex(BOOGI_TAP_LINES.length, this.lastBoogiLine, gameRandom);
    this.lastBoogiLine = i;
    const line = BOOGI_TAP_LINES[i];
    if (line) void voice.say(line, 5);
  }

  /**
   * 끝 그림 (기획안 v0.15 R1): 목적지 대사를 하며 부기가 목적지를 가리키고, 목적지에서 반짝.
   * 흐름 칸 goal(3순위), 귀 버튼·부기 첫 누르기(2순위). 판정을 막지 않는다.
   */
  async goal(priority: Priority): Promise<void> {
    const g = this.story.goal;
    if (!g) return;
    const speech = voice.say(g.line, priority);
    // 목적지에서 반짝 — 색 빠진 세상 위(ui 층)에 그려서 금빛 그대로 눈에 띄게
    burst(this.scene, this.layers.ui, 'sparkle', g.at.x, g.at.y, 'some');
    await Promise.all([speech, this.boogiPoint(g.at.x, g.at.y)]);
  }

  /**
   * 귀 버튼 (그림 3차 + v0.15): 도구 쓰기 단계면 끝 그림, 그 밖엔 마지막 안내 대사
   * (카드·연타·미션 질문, 콕 누르기 안내 …). 말한 대사 ID를 돌려준다 (기록용).
   */
  listen(): string | undefined {
    if (this.active?.toolUse && this.story.goal && !this.overlay) {
      void this.goal(2);
      return this.story.goal.line;
    }
    const ref = voice.lastGuide ?? this.story.lines.problem ?? this.story.lines.intro;
    if (ref) void voice.say(ref, 2);
    return ref;
  }

  private onObjectTap(id: string, p: Phaser.Input.Pointer): void {
    if (this.isDragPress(p) || !this.wasTap(p)) return;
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
    if (this.plugins().some((pl) => pl.capturesTaps)) return;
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
        this.meaningful();
        events.emit({ ev: 'pickup', tool, spot: id });
        // 숨김 자리마다 다른 줍기 연출 (v0.18 pickup_anim — 1-1 깃발, 1-3 실패), 없으면 공통
        void this.perform(o.pickup_anim ?? content.fallbacks?.pickup ?? '', id, 2).then(() =>
          this.renderBag(),
        );
        return;
      }
      case 'prank':
        void this.prank(id);
        return;
      case 'clue': {
        // 단서: 누를 때마다 다음 연출, 끝까지 가면 마지막 것 (장난 횟수·힌트 시계와 상관없음)
        const n = this.clueTaps.get(id) ?? 0;
        this.clueTaps.set(id, n + 1);
        events.emit({ ev: 'clue', id, n: n + 1 });
        const anim = this.view.tapAnimOf(id) ?? o.anims[Math.min(n, o.anims.length - 1)];
        if (anim) void this.perform(anim, id, 2, false);
        return;
      }
      default: {
        const anim = this.view.tapAnimOf(id) ?? (o.role === 'deco' ? o.anim : undefined);
        if (anim) void this.perform(anim, id, 5);
        else void playOnce(this.scene, v.sprite, 'squash');
      }
    }
  }

  /**
   * 장난 포인트 (기획안 5장): 같은 장난은 3번까지 크게, 넘으면 짧게(말랑만).
   * 처음 넘었을 때 한 번, 부기가 웃으며 문제 쪽을 가리킨다. 힌트 시계는 되돌리지 않는다.
   */
  private async prank(id: string): Promise<void> {
    const v = this.view.objects.get(id);
    const o = v?.data;
    if (o?.role !== 'prank' || !v?.sprite) return;
    const { full, nudge } = this.pranks.tap(id);
    events.emit({ ev: 'prank', id, full });
    if (full) {
      await this.perform(this.view.tapAnimOf(id) ?? o.anim, id, 5, false);
      return;
    }
    void playOnce(this.scene, v.sprite, 'squash');
    if (nudge) {
      const spot = this.hints.problemSpot();
      void voice.say(COMMON_LINES.prankEnough, 2);
      if (spot) await this.boogiPoint(spot.x, spot.y);
    }
  }

  /**
   * 학습 미션 (flow의 mission:<미션>). 숫자 돌을 고르거나 같이 세고 나면 resolve.
   * 문제는 무작위로, 바로 전 판에 낸 문제는 빼고 고른다 (기획안 v0.13 미션 셔플, 저장 progress.missions)
   */
  mission(id: string): Promise<void> {
    const m = this.story.missions.find((x) => x.id === id);
    if (!m) return Promise.resolve();
    const key = missionKey(this.story.id, m.id);
    const pr = progress();
    const host = {
      scene: this.scene,
      layers: this.layers,
      view: this.view,
      say: (r: string, p: Priority) => voice.say(r, p),
    };
    let make: (done: () => void) => InteractionPlugin & { stop(): void };
    if (isNumberMission(m)) {
      const q = pickQuestion(m, pr.missions[key], gameRandom);
      pr.missions[key] = q.index;
      events.emit({
        ev: 'mission_start',
        id: m.id,
        problem: q.index,
        a: q.a,
        b: q.b,
        answer: q.answer,
      });
      make = (done) => new MissionBoard(host, m, q, done);
    } else {
      // 고르기 미션 (v0.18): 물을 것도 바로 전 것은 빼고 (같은 저장 칸)
      const { index, choice } = pickChoice(m, pr.missions[key], gameRandom);
      pr.missions[key] = index;
      events.emit({ ev: 'mission_start', id: m.id, problem: index, choice: choice.id });
      make = (done) => new ChoiceBoard(host, m, index, done);
    }
    void writeSave();
    return new Promise<void>((resolve) => {
      const board = make(() => {
        board.stop();
        this.overlay = null;
        events.emit({ ev: 'mission_end', id: m.id });
        resolve();
      });
      this.overlay = board;
    });
  }

  /** 도구(탭-탭이면 손에 든 도구, 끌기면 끈 도구, 없으면 맨손)를 대상에 쓴다 */
  private async useOn(
    target: string,
    tool: string | null = this.bag.selected,
    via?: 'drag',
  ): Promise<void> {
    const tag = via ? { via } : {};
    const n = tool ? 0 : (this.bareCount.get(target) ?? 0) + 1;
    if (!tool) this.bareCount.set(target, n);
    const fb = content.fallbacks;
    if (!fb) return;
    const r = judgeUse(this.story, fb, tool, target, n, config.bag.bare_hand_bag_point_from);
    this.meaningful();
    // 시범 시계 (v0.15): 써 본 도구, 엉뚱한 반응(엉뚱한 답·도구 공통 반응) 횟수
    if (tool) this.watch?.toolUsed(tool);
    if ((r.kind === 'answer' && r.answer.kind === 'silly') || r.kind === 'fallback')
      this.watch?.sillySeen();
    if (config.bag.deselect_after_use) this.bag.deselect();
    this.renderBag();
    if (r.kind === 'answer') {
      events.emit({
        ev: 'attempt',
        tool,
        target,
        result: r.answer.kind,
        answer: r.answer.id,
        ...tag,
      });
      await this.answer(r.answer, target, tool ?? undefined);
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
      events.emit({ ev: 'attempt', tool, target, result: 'fallback', ...tag });
      await this.perform(r.anim, target, 2, true, tool ?? undefined);
    }
  }

  /** 정답·숨은 정답이면 연출 뒤 단계를 끝내고, 엉뚱한 답이면 연출만 */
  private async answer(a: Answer, target?: string, tool?: string): Promise<void> {
    const step = this.active;
    const win = solves(a);
    await this.perform(a.anim, target, win ? 1 : 2, true, tool);
    if (win && step?.data.until === 'answer') {
      const at = target
        ? this.view.centerOf(target)
        : a.via
          ? this.view.centerOf(viaTarget(a.via))
          : undefined;
      this.lastOrigin = at;
      this.solvedBy = a.id;
      this.finishStep(step.id);
    }
  }

  /** 조작으로 낸 답 (그려서 잇기 draw:, 기울여 굴리기 roll:, v0.18) */
  private async viaAnswer(step: ActiveStep, via: string): Promise<boolean> {
    const a = judgeVia(this.story, via);
    if (!a) return false;
    const target = viaTarget(via);
    const tool = via.startsWith('roll:') ? 'roll' : 'draw';
    events.emit({ ev: 'attempt', tool, target, result: a.kind, answer: a.id });
    this.meaningful();
    if (this.active !== step) return false;
    await this.answer(a, target);
    return solves(a);
  }

  // ───────────── 연출 ─────────────

  /** 연출 하나. 장면 JSON에 없으면 공통 반응(fallbacks.json)에서 찾는다 */
  /** 흐름의 anim:<연출> (PR-A2) — 이야기 연출이라 대사는 나레이션 순위 */
  storyAnim(animId: string): Promise<void> {
    return this.perform(animId, undefined, 3);
  }

  perform(
    animId: string,
    target: string | undefined,
    priority: Priority,
    busy = true,
    tool?: string,
  ): Promise<void> {
    const cues: Cue[] | undefined = this.story.anims[animId] ?? content.fallbacks?.anims[animId];
    if (!cues) return Promise.resolve();
    const run = runCues(cues, {
      scene: this.scene,
      view: this.view,
      layers: this.layers,
      still: this.still,
      target,
      tool,
      linePriority: priority,
      styleDrawing: (style) => {
        for (const pl of this.plugins()) pl.style?.(style);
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

  /** 부기가 한쪽을 쳐다보듯 기울며 살짝 다가갔다 제자리로 (힌트 1단계·가방 가리키기) */
  boogiLookAt(x: number, y: number): Promise<void> {
    const home = this.boogiHome;
    const dx = Math.sign(x - home.x) * 60;
    const dy = Math.sign(y - home.y) * 30;
    return this.boogiTrip(home.x + dx, home.y + dy, Math.sign(dx) * 12, 350, 500);
  }

  /** 부기가 단서 쪽으로 다가가 가리켰다가 제자리로 (힌트 2단계·장난 안내) */
  boogiPoint(x: number, y: number): Promise<void> {
    const home = this.boogiHome;
    const k = config.hint.point_share;
    const tx = home.x + (x - home.x) * k;
    const ty = home.y + (y - home.y) * k;
    const tilt = Math.sign(x - home.x) * 20;
    return this.boogiTrip(tx, ty, tilt, 600, config.hint.point_hold_sec * 1000);
  }

  private async boogiTrip(
    x: number,
    y: number,
    angle: number,
    ms: number,
    holdMs: number,
  ): Promise<void> {
    const b = this.view.boogi;
    const home = this.boogiHome;
    // 앞 나들이는 여기서 끝난 것으로 (그걸 기다리던 연출이 갇히지 않게 — motion/tween.ts)
    cutTweens(this.scene, b);
    const stillMine = takeTurn(b);
    await tweenAsync(this.scene, { targets: b, x, y, angle, duration: ms, ease: 'Sine.easeInOut' });
    if (!stillMine()) return;
    await tweenAsync(this.scene, {
      targets: b,
      x: home.x,
      y: home.y,
      angle: 0,
      delay: holdMs,
      duration: ms,
      ease: 'Sine.easeInOut',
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
