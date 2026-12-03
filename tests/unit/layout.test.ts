import { describe, expect, it } from 'vitest';
import { bagSlotYs, bagStrip, cardXs, fitScale, hitRect, stageSpan } from '../../src/logic/layout';

describe('화면 배치 계산', () => {
  it('그림을 상자 안에 비율을 지켜 맞춘다', () => {
    expect(fitScale(200, 100, 100, 100)).toBe(0.5);
    expect(fitScale(100, 200, 100, 100)).toBe(0.5);
  });

  it('터치 영역은 보이는 크기의 1.2배, 작으면 최소 크기', () => {
    // 그림 100×100, 배율 1 → 120×120
    expect(hitRect(100, 100, 1, 1.2, 50)).toEqual({ x: -10, y: -10, w: 120, h: 120 });
    // 아주 작은 그림 20×20 → 최소 160
    const small = hitRect(20, 20, 1, 1.2, 160);
    expect(small.w).toBe(160);
    expect(small.x).toBe(-70);
    // 배율이 0.5면 그림 기준 크기로 나눠서 돌려준다
    expect(hitRect(400, 200, 0.5, 1.2, 10).w).toBeCloseTo(480);
  });

  it('가방 띠는 config 한 줄로 좌우가 바뀐다 (형 결정 ②)', () => {
    expect(bagStrip('right', 280, 2560)).toEqual({ x0: 2280, x1: 2560, cx: 2420 });
    expect(bagStrip('left', 280, 2560)).toEqual({ x0: 0, x1: 280, cx: 140 });
    expect(stageSpan('right', 280, 2560)).toEqual({ x0: 0, x1: 2280, cx: 1140 });
    expect(stageSpan('left', 280, 2560)).toEqual({ x0: 280, x1: 2560, cx: 1420 });
  });

  it('가방 칸은 위에서부터 차례로', () => {
    expect(bagSlotYs(3, 100, 10, 40)).toEqual([90, 200, 310]);
  });

  it('시작 화면 카드는 가운데 정렬', () => {
    const xs = cardXs(2, 800, 100, 2560);
    expect((xs[0] ?? 0) + (xs[1] ?? 0)).toBe(2560);
  });
});
