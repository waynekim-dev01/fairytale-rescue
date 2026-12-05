import { describe, expect, it } from 'vitest';
import { loadBundle } from '../../src/content/bundle';
import { Bag } from '../../src/logic/bag';
import { narrowTools } from '../../src/logic/hints';
import {
  countTargets,
  MissionTry,
  missionAnswer,
  missionKey,
  missionLayout,
  pickChoice,
  pickQuestion,
} from '../../src/logic/mission';
import { pickIndex, seeded } from '../../src/logic/rng';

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

describe('미션 셔플 (기획안 v0.13)', () => {
  const m = {
    kind: 'add' as const,
    problems: [
      { a: 2, b: 1, line: 'q_a' },
      { a: 1, b: 2, line: 'q_b' },
      { a: 2, b: 2, line: 'q_c' },
      { a: 3, b: 1, line: 'q_d' },
      { a: 2, b: 3, line: 'q_e' },
    ],
  };

  it('바로 전 문제는 절대 다시 안 나오고, 나머지는 다 나온다', () => {
    const rand = seeded(7);
    const seen = new Set<number>();
    let last: number | undefined;
    for (let i = 0; i < 200; i++) {
      const q = pickQuestion(m, last, rand);
      expect(q.index).not.toBe(last);
      seen.add(q.index);
      last = q.index;
    }
    expect([...seen].sort()).toEqual([0, 1, 2, 3, 4]);
  });

  it('고른 문제의 숫자·대사·답', () => {
    const q = pickQuestion(m, undefined, () => 0.99);
    expect(q).toEqual({ kind: 'add', a: 2, b: 3, index: 4, line: 'q_e', answer: 5 });
  });

  it('문제가 하나뿐이면 그것만', () => {
    expect(pickIndex(1, 0, Math.random)).toBe(0);
  });

  it('씨앗이 같으면 같은 순서 (브라우저 시험 빌드)', () => {
    const a = seeded(42);
    const b = seeded(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });

  it('저장 열쇠는 장면/미션', () => {
    expect(missionKey('ch01_s2_thorns', 'm_flowers')).toBe('ch01_s2_thorns/m_flowers');
  });
});

describe('고르기 미션 (기획안 v0.18 1-1 모양·1-3 색)', () => {
  const m = {
    choices: [
      { id: 'star', img: 'k_star', shape: 'star' as const, ask: 'ask_star', right: 'right_star' },
      {
        id: 'heart',
        img: 'k_heart',
        shape: 'heart' as const,
        ask: 'ask_heart',
        right: 'right_heart',
      },
      {
        id: 'circle',
        img: 'k_circle',
        shape: 'circle' as const,
        ask: 'ask_circle',
        right: 'right_circle',
      },
    ],
  };

  it('묻는 것은 바로 전 것을 빼고 섞이고, 셋 다 나온다', () => {
    const rand = seeded(3);
    const seen = new Set<string>();
    let last: number | undefined;
    for (let i = 0; i < 100; i++) {
      const q = pickChoice(m, last, rand);
      expect(q.index).not.toBe(last);
      expect(q.choice).toBe(m.choices[q.index]);
      seen.add(q.choice.id);
      last = q.index;
    }
    expect([...seen].sort()).toEqual(['circle', 'heart', 'star']);
  });

  it('틀리면 흔들기만, 정한 횟수째엔 부기가 맞는 것을 가리킴 (같은 판정 MissionTry)', () => {
    const t = new MissionTry(2, 2);
    expect(t.pick(0)).toBe('try_again');
    expect(t.pick(1)).toBe('count_together');
    expect(new MissionTry(1, 1).pick(1)).toBe('right');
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
