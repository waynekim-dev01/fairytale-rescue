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
  /** 그려서 이은 답을 판정·연출. 장면을 풀었으면 true */
  drawAnswer(drawTarget: string): Promise<boolean>;
  /** 단계 끝 (until: done) */
  finishStep(helped?: boolean): void;
  /** 장면 JSON(또는 공통 반응)의 연출 하나 */
  runAnim(animId: string, target?: string): Promise<void>;
  say(lineRef: string): Promise<unknown>;
}

export interface InteractionPlugin {
  /** 화면 전체에 깔리는 손짓을 받는다 (그리기·연타). 처리했으면 true */
  onPointerDown?(p: Phaser.Input.Pointer): boolean;
  onPointerMove?(p: Phaser.Input.Pointer): void;
  onPointerUp?(p: Phaser.Input.Pointer): boolean;
  /** 힌트 2·3단계를 조작마다 다르게 보여 줄 때 */
  hint?(stage: 1 | 2 | 3): boolean;
  /** 이 그림을 이 조작이 쓰는가 (같은 그림을 탭으로 처리하지 않게) */
  stop(): void;
}

export type PluginFactory = (ctx: PlayContext) => InteractionPlugin;
