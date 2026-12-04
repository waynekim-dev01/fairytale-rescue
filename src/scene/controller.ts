import type Phaser from 'phaser';
import { config } from '../app/config';
import { content } from '../app/content';
import { events } from '../app/events';
import { voice } from '../app/voice';
import { playSfx } from '../audio/sfx';
import type { Priority } from '../audio/voice-queue';
import { COMMON_LINES, ENGINE_SFX } from '../content/required';
import type { Answer, Scene, Step } from '../content/schema/scene';
import type { Cue } from '../cues/catalog';
import { runCues } from '../cues/runner';
import { PLUGINS } from '../interactions/index';
import type { InteractionPlugin, PlayContext } from '../interactions/types';
import { Bag } from '../logic/bag';
import { isTap } from '../logic/gestures';
import { PrankCounter } from '../logic/hints';
import { judgeDraw, judgeUse, solves } from '../logic/judge';
import { bagStrip } from '../logic/layout';
import { missionKey, pickQuestion } from '../logic/mission';
import { gameRandom } from '../logic/rng';
import { burst } from '../motion/particles';
import { playOnce } from '../motion/presets';
import { cutTweens, takeTurn, tweenAsync } from '../motion/tween';
import { progress, writeSave } from '../storage/save';
import { ripple } from '../ui/widgets';
import { HintDirector } from './hint-director';
import type { Layers } from './layers';
import { MissionBoard } from './mission-board';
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

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly story: Scene,
    private readonly view: SceneView,
    private readonly layers: Layers,
    private readonly still: StillAlive,
  ) {
    this.bag = new Bag(story, config.pot.capacity);
    this.boogiHome = { x: view.boogi.x, y: view.boogi.y };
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
        this.presses.set(p.id, {
          x: p.x,
          y: p.y,
          maxMove: 0,
          inBag: p.x >= strip.x0 && p.x <= strip.x1,
        });
        for (const pl of this.plugins()) pl.onPointerDown?.(p);
      },
    );
    scene.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      const press = this.presses.get(p.id);
      if (!press || !p.isDown) return;
      press.maxMove = Math.max(press.maxMove, Math.hypot(p.x - press.x, p.y - press.y));
      const stroke = !this.wasTap(p);
      for (const pl of this.plugins()) pl.onPointerMove?.(p, stroke);
    });
    scene.input.on(
      'pointerup',
      (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
        if (!this.presses.has(p.id) || onButton(over)) return;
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
    if (!this.plugins().some((pl) => pl.strokes)) return true;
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
    this.meaningful();
    events.emit({ ev: 'tool_select', tool: this.bag.selected });
  }

  private onPotTap(p: Phaser.Input.Pointer): void {
    if (!this.wasTap(p)) return;
    void playOnce(this.scene, this.view.pot, 'squash');
    if (this.isBusy || !this.active?.combine) return;
    const r = this.bag.tapPot();
    this.renderBag();
    if (r.kind === 'empty') return;
    this.meaningful();
    if (r.kind === 'added') {
      playSfx(ENGINE_SFX.tap);
      events.emit({ ev: 'pot', result: 'added', tools: [r.tool] });
      burst(this.scene, this.layers.stage, 'sparkle', this.view.pot.x, this.view.pot.y, 'few');
    } else if (r.kind === 'returned') {
      events.emit({ ev: 'pot', result: 'returned', tools: r.returned });
    } else if (r.kind === 'pong') {
      events.emit({ ev: 'pot', result: 'pong', tools: r.returned });
      playSfx(ENGINE_SFX.pong);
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
        void this.perform(content.fallbacks?.pickup ?? '', id, 2).then(() => this.renderBag());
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
        const anim = o.anims[Math.min(n, o.anims.length - 1)];
        if (anim) void this.perform(anim, id, 2, false);
        return;
      }
      default:
        if (o.role === 'deco' && o.anim) void this.perform(o.anim, id, 5);
        else void playOnce(this.scene, v.sprite, 'squash');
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
      await this.perform(o.anim, id, 5, false);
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
    const q = pickQuestion(m, pr.missions[key], gameRandom);
    pr.missions[key] = q.index;
    void writeSave();
    events.emit({
      ev: 'mission_start',
      id: m.id,
      problem: q.index,
      a: q.a,
      b: q.b,
      answer: q.answer,
    });
    return new Promise<void>((resolve) => {
      const board = new MissionBoard(
        {
          scene: this.scene,
          layers: this.layers,
          view: this.view,
          say: (r, pr) => voice.say(r, pr),
        },
        m,
        q,
        () => {
          board.stop();
          this.overlay = null;
          events.emit({ ev: 'mission_end', id: m.id });
          resolve();
        },
      );
      this.overlay = board;
    });
  }

  /** 손에 든 도구(없으면 맨손)를 대상에 쓴다 */
  private async useOn(target: string): Promise<void> {
    const tool = this.bag.selected;
    const n = tool ? 0 : (this.bareCount.get(target) ?? 0) + 1;
    if (!tool) this.bareCount.set(target, n);
    const fb = content.fallbacks;
    if (!fb) return;
    const r = judgeUse(this.story, fb, tool, target, n, config.bag.bare_hand_bag_point_from);
    this.meaningful();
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
    this.meaningful();
    if (this.active !== step) return false;
    await this.answer(a, drawTarget);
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
