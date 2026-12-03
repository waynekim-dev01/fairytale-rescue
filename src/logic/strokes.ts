import { connects, distance, type Pt, shouldJoin } from './gestures';

/**
 * 그린 선 장부 (기획안 4장 draw_connect). Phaser 없음 — 시험할 수 있게.
 * - 선을 긋기 시작하면: 앞 선이 끝난 지 1.5초 안이고 앞 선 끝 근처면 그 선에 이어 붙인다
 * - 선을 떼면: 선의 처음과 끝이 어느 받침 쌍의 양쪽 받침 영역 안인지 본다
 * 모양은 보지 않는다 — 어떻게 그려도 아이 그림이 그대로 산다.
 */
export interface Anchor {
  id: string;
  a: Pt;
  b: Pt;
}

export interface Stroke {
  id: number;
  points: Pt[];
  /** 마지막으로 손을 뗀 때 (초). 긋는 중이면 undefined */
  endAt?: number;
}

export interface StrokeRules {
  radius: number;
  joinGapSec: number;
  pointGap: number;
}

export class StrokeBook {
  readonly strokes: Stroke[] = [];
  private nextId = 1;

  constructor(
    private readonly anchors: Anchor[],
    private readonly rules: StrokeRules,
  ) {}

  /** 선 긋기 시작. 앞 선에 이어 붙이면 그 선을, 아니면 새 선을 돌려준다 */
  begin(start: Pt, atSec: number): { stroke: Stroke; joined: boolean } {
    const prev = this.strokes[this.strokes.length - 1];
    const prevEnd = prev?.points[prev.points.length - 1];
    if (
      prev &&
      shouldJoin(prevEnd, prev.endAt, start, atSec, this.rules.joinGapSec, this.rules.radius)
    ) {
      prev.endAt = undefined;
      this.add(prev, start);
      return { stroke: prev, joined: true };
    }
    const stroke: Stroke = { id: this.nextId++, points: [start] };
    this.strokes.push(stroke);
    return { stroke, joined: false };
  }

  /** 점 하나 더하기 (앞 점과 pointGap보다 가까우면 건너뜀). 더했으면 true */
  add(stroke: Stroke, p: Pt): boolean {
    const last = stroke.points[stroke.points.length - 1];
    if (last && distance(last, p) < this.rules.pointGap) return false;
    stroke.points.push({ x: p.x, y: p.y });
    return true;
  }

  /** 손을 뗌. 이어진 받침 쌍의 ID (없으면 null) */
  end(stroke: Stroke, atSec: number): string | null {
    stroke.endAt = atSec;
    return this.connectedAnchor(stroke);
  }

  connectedAnchor(stroke: Stroke): string | null {
    for (const an of this.anchors) {
      if (connects(stroke.points, an.a, an.b, this.rules.radius)) return an.id;
    }
    return null;
  }

  remove(stroke: Stroke): void {
    const i = this.strokes.indexOf(stroke);
    if (i >= 0) this.strokes.splice(i, 1);
  }
}

/** 선을 부드럽게 (앞뒤 n개 점의 평균). 처음과 끝 점은 그대로 둔다 */
export function smooth(points: Pt[], n = 2): Pt[] {
  if (points.length < 3) return points.map((p) => ({ ...p }));
  return points.map((p, i) => {
    if (i === 0 || i === points.length - 1) return { ...p };
    let sx = 0;
    let sy = 0;
    let c = 0;
    for (let k = Math.max(0, i - n); k <= Math.min(points.length - 1, i + n); k++) {
      const q = points[k];
      if (!q) continue;
      sx += q.x;
      sy += q.y;
      c++;
    }
    return { x: sx / c, y: sy / c };
  });
}

/** 선을 옆으로 d만큼 민 선 (무지개 띠 그리기용). 각 점의 법선 방향으로 민다 */
export function offsetLine(points: Pt[], d: number): Pt[] {
  return points.map((p, i) => {
    const a = points[Math.max(0, i - 1)] ?? p;
    const b = points[Math.min(points.length - 1, i + 1)] ?? p;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    return { x: p.x - (dy / len) * d, y: p.y + (dx / len) * d };
  });
}
