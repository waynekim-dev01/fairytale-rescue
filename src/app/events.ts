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
  | {
      ev: 'attempt';
      tool: string | null;
      target: string;
      result: string;
      answer?: string;
      /** 끌어다 놓아서 썼으면 "drag" (기획안 v0.15). 탭-탭이면 없음 */
      via?: 'drag';
    }
  | { ev: 'pot'; result: string; tools: string[]; via?: 'drag' }
  /** 가방 도구를 끌어다 놓음 (v0.15): 놓은 결과와 놓은 곳(물체·도구 ID, 냄비는 "pot", 빈 곳은 null) */
  | {
      ev: 'drag';
      tool: string;
      to: 'use' | 'combine' | 'pot' | 'tap' | 'return';
      on: string | null;
    }
  | { ev: 'pickup'; tool: string; spot: string }
  | { ev: 'draw'; connected: string | null; points: number }
  | { ev: 'step'; step: string; state: 'start' | 'done'; helped?: boolean }
  | { ev: 'cards'; picked: number[]; right: boolean; helped: boolean }
  | { ev: 'mash'; fill: number; helped: boolean }
  /** 0 = 8초 조작 힌트 (v0.15), 1·2·3 = 정답 힌트 */
  | { ev: 'hint'; stage: 0 | 1 | 2 | 3 | 'narrow' | 'narrow_tap' }
  /** 처음 한 번 시범 (v0.15): 가방·합치기·그리기 */
  | { ev: 'demo'; kind: string; state: 'start' | 'end' }
  /** 가만히 있으면 나오는 단서 (v0.15, 1-4 꼬르륵) */
  | { ev: 'idle_clue'; anim: string }
  /** 꿈 구름에 스티커를 붙임 (v0.18 1-5) — 결말 그림 재료로 저장 */
  | { ev: 'sticker'; id: string; x: number; y: number; silly: boolean; n: number }
  /** 주문 덩어리 하나에 불이 켜짐 (v0.18 1-5): auto = 기다려서 저절로 */
  | { ev: 'spell'; n: number; auto: boolean }
  /** 화면 전환 (기획안 v0.19): 책장 넘기기·흐려졌다 나타나기 */
  | {
      ev: 'transition';
      kind: 'page' | 'fade';
      dir: 'forward' | 'back';
      to: string;
      state: 'start' | 'end';
    }
  /** 기울여 굴리기 (v0.18): 센서로 할지 끌기로 할지 정함, 너무 세게 */
  | { ev: 'tilt'; mode?: 'sensor' | 'drag'; strong?: boolean }
  /** 챕터 결말 (v0.18 1-5): 결말 그림을 찍고 챕터 도장 */
  | { ev: 'chapter_done'; chapter: string; first: boolean }
  | { ev: 'prank'; id: string; full: boolean }
  | { ev: 'mission_start'; id: string; problem: number; a: number; b: number; answer: number }
  /** 고르기 미션 (v0.18): 물은 것 (choice ID) */
  | { ev: 'mission_start'; id: string; problem: number; choice: string }
  | { ev: 'mission'; id: string; picked: number; right: boolean }
  /** 고르기 미션: 고른 것 (choice ID), helped = 부기가 가리켜 줌 */
  | { ev: 'mission'; id: string; picked: string; right: boolean; helped?: boolean }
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
