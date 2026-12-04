import type { MapPlace, Scene } from '../content/schema/scene';
import type { Pt } from './gestures';

/**
 * 진행과 챕터 지도 계산 (기획안 v0.12, 설계안 5-1·10절). Phaser·브라우저 없음 — 시험할 수 있게.
 * - 깬 장면, 찾은 방법(정답·숨은 정답) 도장, 지도에서 구조대원이 서 있는 장소
 * - 장소 상태(그리는 중·잠김·열림·깸), 다음에 할 장소, 깡충깡충 뛰는 길
 */
export interface SceneProgress {
  cleared: boolean;
  /** 장면을 푼 정답·숨은 정답 ID, 찾은 순서대로 (겹치지 않음) */
  found: string[];
}

export interface Progress {
  scenes: Record<string, SceneProgress>;
  /** 챕터마다 구조대원이 서 있는 장면 번호 */
  map_here: Record<string, number>;
  /** 미션마다 바로 전에 낸 문제 번호 ("장면ID/미션ID" → 번호) — 다음 판에 같은 문제를 빼려고 */
  missions: Record<string, number>;
  /** 한 번 본 이야기·화면 ("ch01_s0_prologue", "map:ch01") — 처음 한 번만 나오는 것들 (PR-A2) */
  seen: string[];
}

export const emptyProgress = (): Progress => ({
  scenes: {},
  map_here: {},
  missions: {},
  seen: [],
});

type SceneLike = Pick<Scene, 'id' | 'answers'>;

const solving = (kind: string) => kind === 'correct' || kind === 'hidden';

/** 장면을 끝까지 했을 때: 깸 표시 + (새로 찾은 방법이면) 도장 */
export function recordSolve(
  pr: Progress,
  scene: SceneLike,
  answerId: string | undefined,
): { firstClear: boolean; newStamp: boolean } {
  const sp = pr.scenes[scene.id] ?? { cleared: false, found: [] };
  pr.scenes[scene.id] = sp;
  const firstClear = !sp.cleared;
  sp.cleared = true;
  const answer = scene.answers.find((a) => a.id === answerId && solving(a.kind));
  const newStamp = !!answer && !sp.found.includes(answer.id);
  if (answer && newStamp) sp.found.push(answer.id);
  return { firstClear, newStamp };
}

/** 도장 칸: 정답 칸(찾은 순서대로 왼쪽부터) + 숨은 정답 칸. null = 빈 칸 */
export function stamps(
  pr: Progress,
  scene: SceneLike,
): { regular: (string | null)[]; hidden: (string | null)[] } {
  const found = pr.scenes[scene.id]?.found ?? [];
  const fill = (kind: string) => {
    const ids = scene.answers.filter((a) => a.kind === kind).map((a) => a.id);
    const got = found.filter((id) => ids.includes(id));
    return ids.map((_, i) => got[i] ?? null);
  };
  return { regular: fill('correct'), hidden: fill('hidden') };
}

export function stampCount(pr: Progress, scene: SceneLike): { got: number; all: number } {
  const s = stamps(pr, scene);
  const slots = [...s.regular, ...s.hidden];
  return { got: slots.filter((x) => x !== null).length, all: slots.length };
}

export type PlaceState = 'drawing' | 'locked' | 'open' | 'cleared';

/**
 * 장소 상태: 장면 파일이 없으면 "그리는 중", 깼으면 "깸",
 * 순서대로 열기가 켜져 있고 바로 앞 장소를 아직 못 깼으면 "잠김", 나머지는 "열림"
 */
export function placeStates(
  places: readonly Pick<MapPlace, 'scene_no'>[],
  sceneFor: (no: number) => SceneLike | undefined,
  pr: Progress,
  unlockInOrder: boolean,
): Map<number, PlaceState> {
  const out = new Map<number, PlaceState>();
  const sorted = [...places].sort((a, b) => a.scene_no - b.scene_no);
  let prevCleared = true;
  for (const pl of sorted) {
    const scene = sceneFor(pl.scene_no);
    const cleared = !!scene && !!pr.scenes[scene.id]?.cleared;
    let state: PlaceState;
    if (!scene) state = 'drawing';
    else if (cleared) state = 'cleared';
    else if (unlockInOrder && !prevCleared) state = 'locked';
    else state = 'open';
    out.set(pl.scene_no, state);
    prevCleared = cleared;
  }
  return out;
}

/** 다음에 할 장소: 열렸지만 안 깬 첫 장소 → 없으면 도장이 가장 덜 찬 깬 장소 → 다 찼으면 없음 */
export function nextPlace(
  states: Map<number, PlaceState>,
  sceneFor: (no: number) => SceneLike | undefined,
  pr: Progress,
): number | null {
  const nos = [...states.keys()].sort((a, b) => a - b);
  const open = nos.find((n) => states.get(n) === 'open');
  if (open !== undefined) return open;
  let best: number | null = null;
  let bestGot = Number.POSITIVE_INFINITY;
  for (const n of nos) {
    const scene = sceneFor(n);
    if (states.get(n) !== 'cleared' || !scene) continue;
    const { got, all } = stampCount(pr, scene);
    if (got < all && got < bestGot) {
      best = n;
      bestGot = got;
    }
  }
  return best;
}

/**
 * 이 장면을 이 답으로 깨고 나면 지도에서 다음에 반짝일 장소 (장면 끝 대사 고르기, PR-A2).
 * 진행은 바꾸지 않는다 (복사본으로 계산).
 */
export function nextAfterSolve(
  places: readonly Pick<MapPlace, 'scene_no'>[],
  sceneFor: (no: number) => SceneLike | undefined,
  pr: Progress,
  scene: SceneLike,
  answerId: string | undefined,
  unlockInOrder: boolean,
): number | null {
  const copy: Progress = structuredClone(pr);
  recordSolve(copy, scene, answerId);
  const states = placeStates(places, sceneFor, copy, unlockInOrder);
  return nextPlace(states, sceneFor, copy);
}

/** 구조대원이 서 있을 장소: 저장된 곳(갈 수 있는 곳이면) → 첫 번째 열린·깬 장소 → 첫 장소 */
export function herePlace(states: Map<number, PlaceState>, saved: number | undefined): number {
  const ok = (n: number | undefined) => {
    const s = n === undefined ? undefined : states.get(n);
    return s === 'open' || s === 'cleared';
  };
  if (ok(saved) && saved !== undefined) return saved;
  const nos = [...states.keys()].sort((a, b) => a - b);
  return nos.find((n) => ok(n)) ?? nos[0] ?? 1;
}

/** 장소마다 구조대원이 서는 자리 (장소 그림 왼쪽 아래) */
export function standPoint(pl: Pick<MapPlace, 'x' | 'y' | 'w' | 'h'>): Pt {
  return { x: pl.x - pl.w / 2 - 10, y: pl.y + pl.h * 0.4 };
}

/**
 * 징검돌: 이웃한 장소 사이(i → i+1)마다 gap 간격으로, 길 양옆으로 살짝 엇갈리게.
 * 장소 그림 위에는 놓지 않는다(양 끝에서 장소 그림 대각선의 반쯤 비움).
 */
export function stonePath(
  places: readonly Pick<MapPlace, 'scene_no' | 'x' | 'y' | 'w' | 'h'>[],
  gap: number,
  zigzag: number,
): Pt[][] {
  const sorted = [...places].sort((a, b) => a.scene_no - b.scene_no);
  const segs: Pt[][] = [];
  for (let i = 0; i + 1 < sorted.length; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const startGap = (Math.hypot(a.w, a.h) / 2) * 0.85;
    const endGap = (Math.hypot(b.w, b.h) / 2) * 0.85;
    const free = len - startGap - endGap;
    const n = Math.max(1, Math.floor(free / gap));
    const pts: Pt[] = [];
    for (let k = 0; k < n; k++) {
      const d = startGap + ((k + 0.5) * free) / n;
      const side = k % 2 === 0 ? 1 : -1;
      pts.push({ x: a.x + ux * d - uy * zigzag * side, y: a.y + uy * d + ux * zigzag * side });
    }
    segs.push(pts);
  }
  return segs;
}

/**
 * 깡충깡충 길: 지나는 징검돌을 차례로 밟고(중간 장소는 위로 건너뜀) → 도착 장소의 서는 자리.
 * maxHops보다 길면 고르게 건너뛰어 줄인다 (도착점은 늘 남김). 같은 장소면 제자리 한 번.
 */
export function hopRoute(
  places: readonly Pick<MapPlace, 'scene_no' | 'x' | 'y' | 'w' | 'h'>[],
  stones: Pt[][],
  fromNo: number,
  toNo: number,
  maxHops: number,
): Pt[] {
  const sorted = [...places].sort((a, b) => a.scene_no - b.scene_no);
  const ia = sorted.findIndex((p) => p.scene_no === fromNo);
  const ib = sorted.findIndex((p) => p.scene_no === toNo);
  const target = sorted[ib];
  if (ia < 0 || ib < 0 || !target) return [];
  if (ia === ib) return [standPoint(target)];
  const pts: Pt[] = [];
  const step = ia < ib ? 1 : -1;
  for (let i = ia; i !== ib; i += step) {
    const seg = step > 0 ? (stones[i] ?? []) : [...(stones[i - 1] ?? [])].reverse();
    pts.push(...seg);
  }
  pts.push(standPoint(target));
  if (pts.length <= maxHops) return pts;
  const out: Pt[] = [];
  for (let k = 1; k <= maxHops; k++) {
    const p = pts[Math.round((k * pts.length) / maxHops) - 1];
    if (p) out.push(p);
  }
  return out;
}
