/**
 * 끌어다 놓기: 놓은 자리 → 할 일 (기획안 v0.15 R6, 설계안 5-2절 ①). Phaser 없음 — 시험할 수 있게.
 *
 * - 대상 위 → 그 도구를 쓴다 (탭-탭과 같은 판정)
 * - 다른 물체(장난·숨김 자리·단서·장식) 위 → 가방으로 돌아가고 그 물체가 말랑
 * - 가방의 다른 도구 위 → 합치기 (합치기 단계가 아니면 가방으로)
 * - 뚝딱 냄비 위 → 냄비에 넣기 (합치기 단계가 아니면 가방으로, 냄비가 말랑)
 * - 자기 칸 위 → 탭 (흔들린 탭도 받아 줌)
 * - 빈 곳 → 가방으로 톡 (실패 아님)
 */
export type DropHit =
  | { kind: 'object'; id: string; role: string }
  | { kind: 'tool'; id: string }
  | { kind: 'pot' }
  | { kind: 'none' };

export type DropAction =
  | { kind: 'use'; target: string }
  | { kind: 'combine'; with: string }
  | { kind: 'pot' }
  | { kind: 'tap' }
  /** bump: 말랑 반응을 보일 물체 ID 또는 "pot" */
  | { kind: 'return'; bump?: string };

export function dropAction(dragged: string, hit: DropHit, canCombine: boolean): DropAction {
  switch (hit.kind) {
    case 'object':
      return hit.role === 'target'
        ? { kind: 'use', target: hit.id }
        : { kind: 'return', bump: hit.id };
    case 'tool':
      if (hit.id === dragged) return { kind: 'tap' };
      return canCombine ? { kind: 'combine', with: hit.id } : { kind: 'return' };
    case 'pot':
      return canCombine ? { kind: 'pot' } : { kind: 'return', bump: 'pot' };
    default:
      return { kind: 'return' };
  }
}

/** 놓은 곳 이름 (기록용): 물체·도구 ID, 냄비는 "pot", 빈 곳은 null */
export function hitName(hit: DropHit): string | null {
  if (hit.kind === 'object' || hit.kind === 'tool') return hit.id;
  return hit.kind === 'pot' ? 'pot' : null;
}
