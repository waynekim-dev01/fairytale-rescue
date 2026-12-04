/**
 * 사건 알림판 (설계안 4절). 모듈끼리 직접 부르지 않고 "무슨 일이 있었다"를 붙인다.
 * 12단계 플레이 기록이 이 알림판을 그대로 받아 적는다 → 빠지는 입력이 없다.
 */
export type GameEvent =
  | { ev: 'scene_start'; scene: string; replay: boolean }
  | { ev: 'scene_end'; scene: string; answer?: string }
  | { ev: 'stamp'; scene: string; answer: string | null; new_stamp: boolean; first_clear: boolean }
  | { ev: 'map_tap'; place: number; state: string }
  | { ev: 'tap'; x: number; y: number; hit: string | null; tool: string | null }
  | { ev: 'tool_select'; tool: string | null }
  | { ev: 'attempt'; tool: string | null; target: string; result: string; answer?: string }
  | { ev: 'pot'; result: string; tools: string[] }
  | { ev: 'pickup'; tool: string; spot: string }
  | { ev: 'draw'; connected: string | null; points: number }
  | { ev: 'step'; step: string; state: 'start' | 'done'; helped?: boolean }
  | { ev: 'cards'; picked: number[]; right: boolean; helped: boolean }
  | { ev: 'mash'; fill: number; helped: boolean }
  | { ev: 'hint'; stage: 1 | 2 | 3 | 'narrow' | 'narrow_tap' }
  | { ev: 'prank'; id: string; full: boolean }
  | { ev: 'mission_start'; id: string; problem: number; a: number; b: number; answer: number }
  | { ev: 'mission'; id: string; picked: number; right: boolean }
  | { ev: 'mission_end'; id: string }
  | { ev: 'line'; id: string; src: string; speaker?: string; lag_ms?: number }
  | { ev: 'clue'; id: string; n: number }
  | { ev: 'tap_go'; target: string }
  | { ev: 'story_start'; id: string }
  | { ev: 'listen'; id: string | null }
  | { ev: 'scene_exit'; scene: string }
  | { ev: 'story_end'; id: string }
  | { ev: 'outro_next'; next: number | null; line: string | null };

type Listener = (e: GameEvent) => void;
const listeners = new Set<Listener>();

export const events = {
  emit(e: GameEvent): void {
    for (const l of listeners) l(e);
  },
  on(listener: Listener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
