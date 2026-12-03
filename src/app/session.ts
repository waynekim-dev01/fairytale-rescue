/**
 * 이번에 켠 동안만 기억하는 것 (프로토타입은 진행 저장이 없다 — 지시서 "만들지 않는 것").
 * 같은 장면을 다시 하면 문제 설명을 줄이는 데 쓴다 (기획안 4장).
 */
const played = new Set<string>();

export const session = {
  hasPlayed(sceneId: string): boolean {
    return played.has(sceneId);
  },
  markPlayed(sceneId: string): void {
    played.add(sceneId);
  },
};
