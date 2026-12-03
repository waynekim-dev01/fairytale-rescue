import { describe, expect, it } from 'vitest';
import { HintClock, PrankCounter } from '../../src/logic/hints';

describe('힌트 시계 (15·30·45초, 3분 좁히기)', () => {
  const cfg = {
    stage1_sec: 15,
    stage2_sec: 30,
    stage3_sec: 45,
    narrow_after_sec: 180,
    board_puzzle_max_sec: 60,
    board_puzzle_speedup: 0.5,
  };

  it('입력이 없으면 15·30·45초에 1·2·3단계', () => {
    const c = new HintClock(cfg, false);
    expect(c.advance(14)).toEqual([]);
    expect(c.advance(1)).toEqual([{ kind: 'stage', stage: 1 }]);
    expect(c.advance(15)).toEqual([{ kind: 'stage', stage: 2 }]);
    expect(c.advance(15)).toEqual([{ kind: 'stage', stage: 3 }]);
    expect(c.advance(100)).toEqual([]);
  });

  it('의미 있는 입력은 처음부터, 멈춘 동안은 안 센다', () => {
    const c = new HintClock(cfg, false);
    c.advance(14);
    c.reset();
    expect(c.advance(14)).toEqual([]);
    c.pause();
    expect(c.advance(100)).toEqual([]);
    c.resume();
    expect(c.advance(1)).toEqual([{ kind: 'stage', stage: 1 }]);
  });

  it('놀이 시간 3분이면 한 번 좁히기 (입력으로 되돌아가지 않음)', () => {
    const c = new HintClock(cfg, false);
    for (let i = 0; i < 17; i++) {
      c.advance(10);
      c.reset();
    }
    expect(c.advance(10)).toEqual([{ kind: 'narrow' }]);
  });

  it('보드게임 퍼즐은 60초가 지나면 힌트가 빨라진다', () => {
    const c = new HintClock(cfg, true);
    c.advance(61);
    c.reset();
    expect(c.advance(8)).toEqual([{ kind: 'stage', stage: 1 }]);
  });
});

describe('장난 포인트 3번 제한', () => {
  it('같은 장난은 3번까지 크게, 4번째부터 짧게, 부기 안내는 한 번만', () => {
    const p = new PrankCounter(3);
    expect(p.tap('snail')).toEqual({ full: true, nudge: false });
    p.tap('snail');
    p.tap('snail');
    expect(p.tap('snail')).toEqual({ full: false, nudge: true });
    expect(p.tap('snail')).toEqual({ full: false, nudge: false });
    expect(p.tap('bee')).toEqual({ full: true, nudge: false });
  });
});
