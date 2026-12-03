import { describe, expect, it } from 'vitest';
import { loadBundle } from '../../src/content/bundle';
import { Bag } from '../../src/logic/bag';
import { narrowTools } from '../../src/logic/hints';
import { countTargets, MissionTry, missionAnswer, missionLayout } from '../../src/logic/mission';

describe('학습 미션 (숫자 돌, 틀려도 진행)', () => {
  const flowers = { kind: 'add', a: 2, b: 1 } as const;
  const flames = { kind: 'sub', a: 6, b: 2 } as const;

  it('덧셈 2 + 1 = 3, 뺄셈 6 − 2 = 4', () => {
    expect(missionAnswer(flowers)).toBe(3);
    expect(missionAnswer(flames)).toBe(4);
  });

  it('덧셈은 두 무리, 뺄셈은 앞쪽 b개를 흐리게', () => {
    expect(missionLayout(flowers)).toEqual({ groups: [2, 1], faded: 0 });
    expect(missionLayout(flames)).toEqual({ groups: [6], faded: 2 });
  });

  it('같이 셀 때: 덧셈은 모두, 뺄셈은 남은 것만', () => {
    expect(countTargets(flowers)).toEqual([0, 1, 2]);
    expect(countTargets(flames)).toEqual([2, 3, 4, 5]);
  });

  it('한 번 틀리면 같이 세고 진행 (기준 1번)', () => {
    const t = new MissionTry(3, 1);
    expect(t.pick(5)).toBe('count_together');
    expect(new MissionTry(3, 1).pick(3)).toBe('right');
    const t2 = new MissionTry(4, 2);
    expect(t2.pick(1)).toBe('try_again');
    expect(t2.pick(2)).toBe('count_together');
  });
});

describe('3분 뒤 도구 좁히기', () => {
  const bundle = loadBundle();
  const thorns = bundle.scenes.find((s) => s.id === 'ch01_s2_thorns');
  if (!thorns) throw new Error('시험 데이터가 없어요');

  it('반짝이는 정답 도구 + 다른 정답 도구 2개만 남긴다', () => {
    const inBag = ['glove', 'scissors', 'carrot', 'watering_can'];
    expect(narrowTools(thorns, inBag, 'carrot', 2)).toEqual(['carrot', 'glove']);
  });

  it('좁힌 뒤 흐린 도구는 고를 수 없고, 새로 주운 도구는 쓸 수 있다', () => {
    const bag = new Bag(thorns, 2);
    bag.narrowed = new Set(['carrot', 'glove']);
    expect(bag.select('watering_can')).toBeNull();
    expect(bag.select('carrot')).toBe('carrot');
    bag.pickup('bandage');
    expect(bag.usable('bandage')).toBe(true);
  });
});
