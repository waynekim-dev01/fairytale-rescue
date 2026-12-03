import type { Answer, Fallbacks, Scene } from '../content/schema/scene';

/**
 * 판정: 어떤 도구를(또는 맨손으로) 어느 대상에 썼더니 무엇이 일어나나 (기획안 4장). Phaser 없음.
 *
 * 1) 장면 JSON의 답(정답·숨은 정답·엉뚱한 답)에 딱 맞는 게 있으면 그 답
 * 2) 맨손이면: 대상의 맨손 반응 (없으면 공용 "똑똑?"). 두 번째부터는 부기가 가방을 가리킨다
 * 3) 도구인데 맞는 답이 없으면: 도구 종류별 공통 반응 (물 → 첨벙, 음식 → 냠냠 …)
 * 어떤 경우에도 반응이 있다 (실패 화면 없음).
 */
export type Outcome =
  | { kind: 'answer'; answer: Answer }
  | { kind: 'bare'; anim: string; common: boolean; pointBag: boolean }
  | { kind: 'fallback'; anim: string; common: boolean };

export function judgeUse(
  scene: Scene,
  fallbacks: Fallbacks,
  tool: string | null,
  target: string,
  bareCount: number,
  pointBagFrom: number,
): Outcome {
  const want = tool ?? 'hand';
  const answer = scene.answers.find((a) => a.tool === want && a.target === target);
  if (answer) return { kind: 'answer', answer };

  if (!tool) {
    const obj = scene.objects.find((o) => o.id === target);
    const own = obj?.role === 'target' ? obj.bare_hand : undefined;
    return {
      kind: 'bare',
      anim: own ?? fallbacks.bare_hand,
      common: !own,
      pointBag: bareCount >= pointBagFrom,
    };
  }

  const kind = scene.tools.find((t) => t.id === tool)?.kind ?? 'tool';
  const sceneAnim = scene.fallback?.[kind];
  if (sceneAnim) return { kind: 'fallback', anim: sceneAnim, common: false };
  return { kind: 'fallback', anim: fallbacks.by_kind[kind] ?? fallbacks.bare_hand, common: true };
}

/** 그려서 이었을 때의 답 (via "draw:<받침 ID>") */
export function judgeDraw(scene: Scene, drawTarget: string): Answer | undefined {
  return scene.answers.find((a) => a.via === `draw:${drawTarget}`);
}

/** 이 답이 장면을 풀었나 (정답·숨은 정답) */
export function solves(answer: Answer): boolean {
  return answer.kind === 'correct' || answer.kind === 'hidden';
}
