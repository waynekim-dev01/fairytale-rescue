import { describe, expect, it } from 'vitest';
import { connects, isTap, shouldJoin } from '../../src/logic/gestures';

describe('손짓', () => {
  it('0.3초 안에 떼고 거의 안 움직였으면 탭', () => {
    expect(isTap(0.2, 10, 0.3, 40)).toBe(true);
    expect(isTap(0.5, 10, 0.3, 40)).toBe(false);
    expect(isTap(0.2, 100, 0.3, 40)).toBe(false);
  });

  it('선의 양 끝이 받침 안이면 이어졌다 (어느 쪽에서 시작해도)', () => {
    const a = { x: 0, y: 0 };
    const b = { x: 1000, y: 0 };
    expect(
      connects(
        [
          { x: 50, y: 20 },
          { x: 500, y: -200 },
          { x: 960, y: 40 },
        ],
        a,
        b,
        180,
      ),
    ).toBe(true);
    expect(
      connects(
        [
          { x: 960, y: 40 },
          { x: 50, y: 20 },
        ],
        a,
        b,
        180,
      ),
    ).toBe(true);
    expect(
      connects(
        [
          { x: 50, y: 20 },
          { x: 600, y: 0 },
        ],
        a,
        b,
        180,
      ),
    ).toBe(false);
  });

  it('1.5초 안에 앞 선 끝에서 다시 그리면 이어 붙인다', () => {
    const end = { x: 500, y: 0 };
    expect(shouldJoin(end, 10, { x: 520, y: 10 }, 11, 1.5, 180)).toBe(true);
    expect(shouldJoin(end, 10, { x: 520, y: 10 }, 12, 1.5, 180)).toBe(false);
    expect(shouldJoin(end, 10, { x: 900, y: 10 }, 11, 1.5, 180)).toBe(false);
  });
});
