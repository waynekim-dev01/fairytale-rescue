import type Phaser from 'phaser';
import type { Scene, Step } from '../content/schema/scene';
import type { Layers } from '../scene/layers';
import type { SceneView } from '../scene/scene-view';

/**
 * 조작 플러그인이 받는 것 (설계안 4절). 플러그인은 장면 내용을 모른다 — 이 상자를 통해서만 움직인다.
 */
export interface PlayContext {
  scene: Phaser.Scene;
  view: SceneView;
  layers: Layers;
  story: Scene;
  step: Step;
  stepId: string;
  /** 이 조작의 내용 칸 (예: 숫자 카드의 cards, pick) */
  use: { type: string; variant?: string } & Record<string, unknown>;
  /** 연출 중이면 true (그동안은 판정하지 않는다) */
  isBusy(): boolean;
  /** 의미 있는 입력 → 힌트 시계 처음부터 */
  meaningful(): void;
  /**
   * 조작으로 낸 답을 판정·연출 (v0.18): "draw:<그리기 받침>" 그려서 잇기, "roll:<대상>" 기울여 굴리기.
   * 장면을 풀었으면 true
   */
  viaAnswer(via: string): Promise<boolean>;
  /** 단계 끝 (until: done) */
  finishStep(helped?: boolean): void;
  /** 장면 JSON(또는 공통 반응)의 연출 하나 */
  runAnim(animId: string, target?: string): Promise<void>;
  /** 대사 (기본은 반응 순위 2, 도움 대사는 힌트 순위 4로) */
  say(lineRef: string, priority?: 2 | 3 | 4): Promise<unknown>;
}

export interface InteractionPlugin {
  /** 화면에 선을 긋는 조작이면 true → 이 단계에서는 탭·그리기 구분 규칙을 쓴다 (gestures.isTap) */
  readonly strokes?: boolean;
  /** 장면 위를 덮는 조작(숫자 카드·연타)이면 true → 그동안 장면 물체는 판정·연출하지 않는다 */
  readonly capturesTaps?: boolean;
  /** 화면 전체 손짓 (그리기·연타) */
  onPointerDown?(p: Phaser.Input.Pointer): void;
  /** stroke: 지금까지 보면 그리기인가 (탭 → 그리기로만 바뀜) */
  onPointerMove?(p: Phaser.Input.Pointer, stroke: boolean): void;
  /** tap: 탭이었나. 이 조작이 처리했으면 true (빈 곳 동그라미를 띄우지 않음) */
  onPointerUp?(p: Phaser.Input.Pointer, tap: boolean): boolean;
  /** 힌트 2·3단계를 조작마다 다르게 보여 줄 때 (장면 힌트 데이터가 없을 때만 불림) */
  hint?(stage: 1 | 2 | 3): boolean;
  /** 힌트 단계가 나올 때마다 알림 (장면 힌트 데이터가 있어도). 예: 그리기 받침 보이기 */
  onHintStage?(stage: 1 | 2 | 3): void;
  /** 연출의 style_drawing (그린 선을 무지개로 등) */
  style?(style: string): void;
  /** 단계가 끝날 때: 듣기를 멈추고, 답이 된 것만 화면에 남긴다 */
  stop(): void;
}

export type PluginFactory = (ctx: PlayContext) => InteractionPlugin;
