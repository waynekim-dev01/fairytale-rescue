import type { Answer, Fallbacks, Scene } from '../content/schema/scene';

/**
 * 판정: 어떤 도구를(또는 맨손으로) 어느 대상에 썼더니 무엇이 일어나나 (기획안 4장). Phaser 없음.
 *
 * 1) 장면 JSON의 답(정답·숨은 정답·엉뚱한 답)에 딱 맞는 게 있으면 그 답
 * 2) 맨손이면: 대상의 맨손 반응 (없으면 공용 "똑똑?"). 목록이면 n번째로 만질 때 n번째 연출(끝까지 가면
 *    마지막 것, v0.15). 부기가 가방을 가리키는 건 목록을 다 본 다음 번부터
 * 3) 도구인데 맞는 답이 없으면: 도구 종류별 공통 반응 (물 → 첨벙, 음식 → 냠냠 …).
 *    살아 있지 않은 대상이면 by_kind_thing이 먼저 (음식 → "여긴 먹을 입이 없네!", v0.15)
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

  const obj = scene.objects.find((o) => o.id === target);
  if (!tool) {
    const own = bareAnims(obj);
    const n = Math.max(1, bareCount);
    const anim = own[Math.min(n, own.length) - 1];
    return {
      kind: 'bare',
      anim: anim ?? fallbacks.bare_hand,
      common: !anim,
      pointBag: n >= Math.max(1, own.length) + pointBagFrom - 1,
    };
  }

  const kind = scene.tools.find((t) => t.id === tool)?.kind ?? 'tool';
  const sceneAnim = scene.fallback?.[kind];
  if (sceneAnim) return { kind: 'fallback', anim: sceneAnim, common: false };
  const living = obj?.role === 'target' && obj.living === true;
  const thing = living ? undefined : fallbacks.by_kind_thing?.[kind];
  if (thing) return { kind: 'fallback', anim: thing, common: true };
  return { kind: 'fallback', anim: fallbacks.by_kind[kind] ?? fallbacks.bare_hand, common: true };
}

/** 대상의 맨손 반응 목록 (하나만 적었으면 한 칸짜리 목록) */
export function bareAnims(obj: Scene['objects'][number] | undefined): string[] {
  if (obj?.role !== 'target' || !obj.bare_hand) return [];
  return Array.isArray(obj.bare_hand) ? obj.bare_hand : [obj.bare_hand];
}

/** 그려서 이었을 때의 답 (via "draw:<받침 ID>") */
export function judgeDraw(scene: Scene, drawTarget: string): Answer | undefined {
  return judgeVia(scene, `draw:${drawTarget}`);
}

/** 조작으로 낸 답 (v0.18): "draw:<받침>" 그려서 잇기, "roll:<대상>" 기울여 굴리기 */
export function judgeVia(scene: Scene, via: string): Answer | undefined {
  return scene.answers.find((a) => a.via === via);
}

/** 조작 답의 대상 ID ("roll:web" → "web") */
export function viaTarget(via: string): string {
  return via.slice(via.indexOf(':') + 1);
}

/** 이 답이 장면을 풀었나 (정답·숨은 정답) */
export function solves(answer: Answer): boolean {
  return answer.kind === 'correct' || answer.kind === 'hidden';
}
