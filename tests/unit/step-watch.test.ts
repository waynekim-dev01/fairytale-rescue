import { describe, expect, it } from 'vitest';
import { StepWatch } from '../../src/logic/step-watch';

const cfg = { combineAfterSec: 40, drawAfterSec: 40, drawAfterSilly: 2, idleClueSec: 25 };

describe('놀이 단계 지켜보기: 시범·단서가 나올 때 (기획안 v0.15)', () => {
  it('합치기 시범: 가위·장갑을 다 써 보면 바로, 아니면 40초', () => {
    const w = new StepWatch(cfg, { combine: { afterUsed: ['glove', 'scissors'] } });
    w.toolUsed('glove');
    expect(w.advance(1)).toBeNull();
    w.toolUsed('scissors');
    expect(w.advance(0)).toBe('combine_demo');
    w.shown('combine_demo');
    expect(w.advance(100)).toBeNull();

    const t = new StepWatch(cfg, { combine: { afterUsed: ['glove', 'scissors'] } });
    expect(t.advance(39)).toBeNull();
    expect(t.advance(1)).toBe('combine_demo');
  });

  it('스스로 합쳤으면 합치기 시범은 없다', () => {
    const w = new StepWatch(cfg, { combine: { afterUsed: ['glove', 'scissors'] } });
    w.skip('combine_demo');
    expect(w.advance(100)).toBeNull();
  });

  it('그리기 시범: 엉뚱한 반응 2번 또는 40초, 합치기 시범이 먼저', () => {
    const w = new StepWatch(cfg, { draw: true });
    w.sillySeen();
    expect(w.advance(1)).toBeNull();
    w.sillySeen();
    expect(w.advance(0)).toBe('draw_demo');

    const both = new StepWatch(cfg, { combine: { afterUsed: ['a', 'b'] }, draw: true });
    expect(both.advance(40)).toBe('combine_demo');
    both.shown('combine_demo');
    expect(both.advance(0)).toBe('draw_demo');
  });

  it('단서: 가만히 있는 동안 정한 간격마다 되풀이, 의미 있는 입력이면 처음부터 (v0.18)', () => {
    const w = new StepWatch(cfg, { idleClue: true });
    expect(w.advance(24)).toBeNull();
    expect(w.advance(1)).toBe('idle_clue');
    w.shown('idle_clue');
    expect(w.advance(24.9)).toBeNull();
    expect(w.advance(0.2)).toBe('idle_clue'); // 또 가만히 25초 → 또
    w.shown('idle_clue');
    expect(w.advance(10)).toBeNull();
    w.meaningful();
    expect(w.advance(24.9)).toBeNull();
    expect(w.advance(0.2)).toBe('idle_clue');
  });
  it('단서 간격 12초 (1-1 고양이, short)', () => {
    const w = new StepWatch({ ...cfg, idleClueSec: 12 }, { idleClue: true });
    expect(w.advance(11.9)).toBeNull();
    expect(w.advance(0.2)).toBe('idle_clue');
  });
});
