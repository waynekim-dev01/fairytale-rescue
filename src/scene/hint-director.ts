import Phaser from 'phaser';
import { config } from '../app/config';
import { events } from '../app/events';
import type { Priority } from '../audio/voice-queue';
import { COMMON_LINES } from '../content/required';
import type { Hints, Scene, Step } from '../content/schema/scene';
import type { InteractionPlugin } from '../interactions/types';
import type { Bag } from '../logic/bag';
import { HintClock, narrowTools } from '../logic/hints';
import type { SceneView } from './scene-view';

export interface HintHost {
  scene: Phaser.Scene;
  view: SceneView;
  story: Scene;
  bag: Bag;
  isBusy(): boolean;
  plugins(): InteractionPlugin[];
  say(ref: string, priority: Priority): Promise<unknown>;
  boogiLookAt(x: number, y: number): Promise<void>;
  boogiPoint(x: number, y: number): Promise<void>;
  renderBag(): void;
  /** 0단계 조작 힌트 연출 (v0.15): 손가락이 가방을 톡톡 */
  opHint(): void;
  /** 연출 중이 아닐 때 매 순간 (시범·단서 시계용, v0.15) */
  tick(dt: number): void;
}

/**
 * 힌트 감독 (기획안 4장 힌트 3단계, 5장 3분 뒤 좁히기). 놀이 단계에서만 돈다.
 * - 시계: logic/hints.ts HintClock. 의미 있는 입력이면 처음부터, 장난·장식·빈 곳·부기 찌르기는 그대로
 * - 연출 중(busy)에는 세지 않는다. 시간은 게임 시계(scene.time.now) — 실제 시간대로 간다
 * - 1단계(15초) 부기가 단서 쪽을 쳐다봄(+ 있으면 혼잣말, 그리기 받침이 희미하게) / 2단계(30초) 다가가 가리키며 혼잣말 /
 *   3단계(45초) 정답 도구 하나가 가방에서 1초에 한 번 반짝 + "부엉? 가방에서 뭔가 반짝반짝하네!"
 * - 힌트 데이터는 단계의 hints → (도구 쓰기 단계면) 장면의 hints. 없으면 조작 플러그인의 hint()
 * - 3분: 도구 쓰기 단계에서 한 번, 부기가 "같이 해볼까?" 하며 도구를 2개로 좁힌다
 */
export class HintDirector {
  private clock?: HintClock;
  private hints?: Hints;
  private toolUse = false;
  private last = 0;
  private readonly tick = () => this.update();

  constructor(private readonly host: HintHost) {
    const { scene } = host;
    scene.events.on(Phaser.Scenes.Events.UPDATE, this.tick);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
      scene.events.off(Phaser.Scenes.Events.UPDATE, this.tick),
    );
  }

  /** 놀이 단계 시작 */
  start(step: Step, toolUse: boolean): void {
    // 도구 쓰기 단계면 0단계 조작 힌트를 기다린다 (v0.15)
    this.clock = new HintClock(config.hint, step.board_puzzle !== undefined, toolUse);
    this.hints = step.hints ?? (toolUse ? this.host.story.hints : undefined);
    this.toolUse = toolUse;
    this.last = this.now();
  }

  /** 놀이 단계 끝: 반짝임·좁히기를 거둔다 */
  stop(): void {
    this.clock = undefined;
    this.host.view.setToolGlow(null);
    if (this.host.bag.narrowed) {
      this.host.bag.narrowed = null;
      this.host.renderBag();
    }
  }

  /** 아이가 가방 도구를 집었다 (탭으로 고르기·끌기, v0.15) */
  bagTouched(): void {
    this.clock?.bagTouched();
  }

  /** 의미 있는 입력 → 시계 처음부터, 반짝임도 멈춤 */
  meaningful(): void {
    this.clock?.reset();
    this.host.view.setToolGlow(null);
  }

  /** 부기가 가리킬 문제 쪽 (장난 안내에도 씀) */
  problemSpot(): { x: number; y: number } | undefined {
    const h = this.hints;
    if (!h) return undefined;
    return this.host.view.centerOf(h[1].point) ?? this.host.view.centerOf(h[0].look);
  }

  private now(): number {
    return this.host.scene.time.now / 1000;
  }

  private update(): void {
    if (!this.clock) return;
    const now = this.now();
    const dt = now - this.last;
    this.last = now;
    if (this.host.isBusy()) return;
    for (const e of this.clock.advance(dt)) {
      if (e.kind === 'stage') this.stage(e.stage);
      else this.narrow();
    }
    this.host.tick(dt);
  }

  private stage(stage: 0 | 1 | 2 | 3): void {
    events.emit({ ev: 'hint', stage });
    if (stage === 0) {
      this.host.opHint();
      return;
    }
    for (const pl of this.host.plugins()) pl.onHintStage?.(stage);
    const h = this.hints;
    if (!h) {
      for (const pl of this.host.plugins()) if (pl.hint?.(stage)) return;
      return;
    }
    const { view } = this.host;
    if (stage === 1) {
      const c = view.centerOf(h[0].look);
      if (c) void this.host.boogiLookAt(c.x, c.y);
      if (h[0].line) void this.host.say(h[0].line, 4);
    } else if (stage === 2) {
      const c = view.centerOf(h[1].point);
      if (c) void this.host.boogiPoint(c.x, c.y);
      void this.host.say(h[1].line, 4);
    } else {
      if (this.host.bag.has(h[2].glow)) view.setToolGlow(h[2].glow);
      void this.host.say(h[2].line ?? COMMON_LINES.hint3, 4);
    }
  }

  private narrow(): void {
    if (!this.toolUse) return;
    const { bag } = this.host;
    const keep = narrowTools(
      this.host.story,
      bag.inBag,
      this.hints?.[2].glow,
      config.hint.narrow_to_tools,
    );
    if (keep.length === 0) return;
    events.emit({ ev: 'hint', stage: 'narrow' });
    bag.narrowed = new Set(keep);
    if (bag.selected && !bag.usable(bag.selected)) bag.deselect();
    this.host.renderBag();
    this.host.view.pulseTools(keep, config.hint.narrow_pulse_sec);
    void this.host.say(COMMON_LINES.together, 2);
  }
}
