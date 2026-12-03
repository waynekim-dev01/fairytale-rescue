import { describe, expect, it } from 'vitest';
import { findValidPick, isValidPick } from '../../src/logic/cards';
import { MashGauge } from '../../src/logic/mash';

describe('숫자 카드 (1-4 방패)', () => {
  it('이어지는 세 장이면 맞다, 순서는 상관없다', () => {
    expect(isValidPick([3, 4, 5], 'run', 3)).toBe(true);
    expect(isValidPick([5, 3, 4], 'run', 3)).toBe(true);
    expect(isValidPick([1, 2, 4], 'run', 3)).toBe(false);
  });

  it('부기가 도와줄 맞는 조합을 찾는다', () => {
    const idx = findValidPick([7, 2, 9, 3, 4], 'run', 3);
    expect(idx?.map((i) => [7, 2, 9, 3, 4][i]).sort()).toEqual([2, 3, 4]);
  });

  it('합 카드', () => {
    expect(isValidPick([2, 3], 'sum', 2, 5)).toBe(true);
    expect(findValidPick([1, 4, 2, 3], 'sum', 2, 5)).toEqual([0, 1]);
  });
});

describe('연타 게이지 (초당 3번 넘게, 70%)', () => {
  const cfg = { min_rate_per_sec: 3, window_sec: 5, success_fill: 0.7, fill_per_sec: 0.2 };

  it('빠르게 두드리면 차오르고 3.5초쯤 70%에 닿는다', () => {
    const g = new MashGauge(cfg, 0);
    for (let t = 0; t <= 4; t += 0.2) g.tap(t);
    expect(g.update(4)).toBeGreaterThanOrEqual(0.7);
    expect(g.succeeded()).toBe(true);
  });

  it('천천히 두드리면 안 차오른다 (그래도 실패는 아니다 — 시간이 끝나면 부기가 도움)', () => {
    const g = new MashGauge(cfg, 0);
    for (let t = 0; t <= 5; t += 1) g.tap(t);
    expect(g.update(5)).toBe(0);
    expect(g.timeUp(5)).toBe(true);
  });
});
