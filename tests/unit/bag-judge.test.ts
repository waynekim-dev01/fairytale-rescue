import { describe, expect, it } from 'vitest';
import { loadBundle } from '../../src/content/bundle';
import { Bag } from '../../src/logic/bag';
import { judgeDraw, judgeUse, solves } from '../../src/logic/judge';

const bundle = loadBundle();
const thorns = bundle.scenes.find((s) => s.id === 'ch01_s2_thorns');
const dragon = bundle.scenes.find((s) => s.id === 'ch01_s4_dragon');
const fallbacks = bundle.fallbacks;
if (!thorns || !dragon || !fallbacks) throw new Error('시험 데이터가 없어요');

describe('가방과 뚝딱 냄비 (형 결정 4·5)', () => {
  it('시작 가방에는 숨은 도구와 만드는 도구가 없다', () => {
    const bag = new Bag(thorns, 2);
    expect(bag.inBag).toEqual(['glove', 'scissors', 'carrot', 'watering_can']);
  });

  it('도구를 톡 하면 고르고, 한 번 더 톡 하면 내려놓는다', () => {
    const bag = new Bag(thorns, 2);
    expect(bag.select('carrot')).toBe('carrot');
    expect(bag.select('carrot')).toBeNull();
  });

  it('장갑 + 가위를 냄비에 하나씩 넣으면 큰 가위 (시간 제한 없음)', () => {
    const bag = new Bag(thorns, 2);
    bag.select('glove');
    expect(bag.tapPot()).toEqual({ kind: 'added', tool: 'glove' });
    expect(bag.has('glove')).toBe(false);
    bag.select('scissors');
    const r = bag.tapPot();
    expect(r).toMatchObject({ kind: 'made', result: 'big_scissors' });
    expect(bag.has('big_scissors')).toBe(true);
    expect(bag.has('scissors')).toBe(false);
  });

  it('안 맞는 두 도구는 "퐁" 하고 가방으로 돌아온다', () => {
    const bag = new Bag(thorns, 2);
    bag.select('carrot');
    bag.tapPot();
    bag.select('watering_can');
    expect(bag.tapPot()).toEqual({ kind: 'pong', returned: ['carrot', 'watering_can'] });
    expect(bag.has('carrot') && bag.has('watering_can')).toBe(true);
  });

  it('아무것도 안 든 채 냄비를 톡 하면 넣은 도구가 가방으로 돌아온다', () => {
    const bag = new Bag(thorns, 2);
    bag.select('glove');
    bag.tapPot();
    expect(bag.tapPot()).toEqual({ kind: 'returned', returned: ['glove'] });
    expect(bag.has('glove')).toBe(true);
  });

  it('칸은 고정: 냄비에 갔다 와도 제 칸으로 돌아오고, 새 도구는 다음 빈 칸을 받는다', () => {
    const bag = new Bag(thorns, 2);
    const start = ['glove', 'scissors', 'carrot', 'watering_can'];
    expect(bag.layout()).toEqual(start);
    bag.select('glove');
    bag.tapPot();
    expect(bag.layout()).toEqual([null, 'scissors', 'carrot', 'watering_can']);
    bag.select('carrot');
    bag.tapPot(); // 퐁
    expect(bag.layout()).toEqual(start);
    bag.pickup('bandage');
    bag.select('glove');
    bag.tapPot();
    bag.select('scissors');
    bag.tapPot(); // 뚝딱 큰 가위
    expect(bag.layout()).toEqual([null, null, 'carrot', 'watering_can', 'bandage', 'big_scissors']);
    bag.take('carrot');
    expect(bag.layout()[2]).toBeNull();
  });

  it('끌어서 도구 위에 놓으면 냄비 없이 바로 합친다 (기획안 v0.15)', () => {
    const bag = new Bag(thorns, 2);
    bag.select('glove');
    expect(bag.combine('glove', 'scissors')).toMatchObject({
      kind: 'made',
      result: 'big_scissors',
    });
    expect(bag.selected).toBeNull();
    expect(bag.has('glove') || bag.has('scissors')).toBe(false);
    expect(bag.has('big_scissors')).toBe(true);
    // 칸은 그대로: 큰 가위는 다음 빈 칸, 장갑·가위 칸은 빈 칸
    expect(bag.layout()).toEqual([null, null, 'carrot', 'watering_can', 'big_scissors']);
  });

  it('끌어서 안 맞는 도구 위에 놓으면 "퐁", 둘 다 가방에 그대로', () => {
    const bag = new Bag(thorns, 2);
    expect(bag.combine('carrot', 'watering_can')).toEqual({
      kind: 'pong',
      returned: ['carrot', 'watering_can'],
    });
    expect(bag.inBag).toEqual(['glove', 'scissors', 'carrot', 'watering_can']);
    expect(bag.combine('carrot', 'carrot')).toEqual({ kind: 'empty' });
  });

  it('끌어서 냄비에 놓으면 고르고 냄비를 톡 한 것과 같다', () => {
    const bag = new Bag(thorns, 2);
    expect(bag.putInPot('glove')).toEqual({ kind: 'added', tool: 'glove' });
    expect(bag.putInPot('scissors')).toMatchObject({ kind: 'made', result: 'big_scissors' });
    expect(bag.putInPot('bandage')).toEqual({ kind: 'empty' });
  });

  it('숨은 도구(반창고)는 풀숲에서 한 번만 줍는다', () => {
    const bag = new Bag(thorns, 2);
    expect(bag.hiddenAt('grass_tuft')).toBe('bandage');
    expect(bag.pickup('bandage')).toBe(true);
    expect(bag.hiddenAt('grass_tuft')).toBeUndefined();
  });
});

describe('판정: 도구 × 대상', () => {
  it('당근 → 두더지 굴은 정답', () => {
    const r = judgeUse(thorns, fallbacks, 'carrot', 'mole_hole', 0, 2);
    expect(r.kind === 'answer' && r.answer.id).toBe('ans_mole');
    expect(r.kind === 'answer' && solves(r.answer)).toBe(true);
  });

  it('당근 → 덤불은 엉뚱한 답 (풀지 않음)', () => {
    const r = judgeUse(thorns, fallbacks, 'carrot', 'thorn_wall', 0, 2);
    expect(r.kind === 'answer' && r.answer.kind).toBe('silly');
    expect(r.kind === 'answer' && solves(r.answer)).toBe(false);
  });

  it('맞는 답이 없으면 도구 종류별 공통 반응 (물뿌리개 → 두더지 굴: 첨벙)', () => {
    expect(judgeUse(thorns, fallbacks, 'watering_can', 'mole_hole', 0, 2)).toEqual({
      kind: 'fallback',
      anim: 'g_splash',
      common: true,
    });
  });

  it('맨손: 대상의 맨손 반응, 두 번째부터 부기가 가방을 가리킴 (반응 하나짜리 대상)', () => {
    const first = judgeUse(thorns, fallbacks, null, 'mole_hole', 1, 2);
    expect(first).toEqual({ kind: 'bare', anim: 'b_mole_peek', common: false, pointBag: false });
    expect(judgeUse(thorns, fallbacks, null, 'mole_hole', 2, 2)).toMatchObject({ pointBag: true });
  });

  it('맨손 반응 목록: 첫 번째·두 번째가 다르고, 가방 가리키기는 목록을 다 본 다음 번부터 (v0.15)', () => {
    expect(judgeUse(thorns, fallbacks, null, 'thorn_wall', 1, 2)).toMatchObject({
      anim: 'b_thorn_poke',
      pointBag: false,
    });
    expect(judgeUse(thorns, fallbacks, null, 'thorn_wall', 2, 2)).toMatchObject({
      anim: 'b_thorn_hurt',
      pointBag: false,
    });
    expect(judgeUse(thorns, fallbacks, null, 'thorn_wall', 3, 2)).toMatchObject({
      anim: 'b_thorn_hurt',
      pointBag: true,
    });
  });

  it('음식을 살아 있지 않은 대상에 쓰면 "여긴 먹을 입이 없네!", 살아 있으면 냠냠 (v0.15)', () => {
    expect(judgeUse(dragon, fallbacks, 'ice_candy', 'fountain_lever', 0, 2)).toEqual({
      kind: 'fallback',
      anim: 'g_no_mouth',
      common: true,
    });
    expect(judgeUse(dragon, fallbacks, 'cake', 'witch', 0, 2)).toEqual({
      kind: 'fallback',
      anim: 'g_munch',
      common: true,
    });
    // 음식이 아닌 도구는 살아 있든 없든 그대로
    expect(judgeUse(dragon, fallbacks, 'fan', 'fountain_lever', 0, 2)).toMatchObject({
      anim: 'g_whoosh',
    });
  });

  it('맨손 정답: 1-4 분수 레버 (형 결정 8)', () => {
    const r = judgeUse(dragon, fallbacks, null, 'fountain_lever', 1, 2);
    expect(r.kind === 'answer' && r.answer.id).toBe('ans_water_curtain');
  });

  it('그려서 이으면 무지개 다리', () => {
    expect(judgeDraw(thorns, 'sky_anchor')?.id).toBe('ans_bridge');
  });
});
