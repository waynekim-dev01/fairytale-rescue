/**
 * 손짓 판단 (Phaser 없음 — 시험할 수 있게).
 * - 탭과 그리기 구분: 0.3초 안에 떼고 거의 안 움직였으면 탭 (기획안 4장 보강 규칙)
 * - 선 잇기: 선의 시작과 끝이 양쪽 받침 영역(반지름 config) 안이면 이어진 것
 * - 이어 그리기: 손을 뗐다가 1.5초 안에, 앞 선의 끝 근처에서 다시 그리면 한 선으로 친다
 */
export interface Pt {
  x: number;
  y: number;
}

export function isTap(
  durationSec: number,
  movedPx: number,
  tapMaxSec: number,
  tapMaxMovePx: number,
): boolean {
  return durationSec <= tapMaxSec && movedPx <= tapMaxMovePx;
}

const near = (p: Pt, q: Pt, r: number) => Math.hypot(p.x - q.x, p.y - q.y) <= r;

/** 선(점 목록)이 받침 a와 b를 이었나 (어느 쪽에서 시작해도 됨) */
export function connects(points: Pt[], a: Pt, b: Pt, radius: number): boolean {
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last) return false;
  return (
    (near(first, a, radius) && near(last, b, radius)) ||
    (near(first, b, radius) && near(last, a, radius))
  );
}

/** 새 선을 앞 선에 이어 붙일까: 앞 선이 끝난 지 joinGapSec 안이고, 앞 선 끝 근처에서 시작했으면 */
export function shouldJoin(
  prevEnd: Pt | undefined,
  prevEndAtSec: number | undefined,
  start: Pt,
  startAtSec: number,
  joinGapSec: number,
  radius: number,
): boolean {
  if (!prevEnd || prevEndAtSec === undefined) return false;
  return startAtSec - prevEndAtSec <= joinGapSec && near(prevEnd, start, radius);
}

/** 움직인 거리 */
export function distance(a: Pt, b: Pt): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
