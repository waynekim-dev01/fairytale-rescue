import { expect } from '@playwright/test';
import { type Game, test } from './game';

/** 1-4 마녀와 용: 카드 방패 → 연타 → 뺄셈 미션 → 정답 3개(눈송이·숨바꼭질·물 커튼) + 숨은 정답(케이크) + 엉뚱한 답 4개 */
async function throughBattle(g: Game): Promise<void> {
  await g.untilStep('shield');
  await g.tapCard(1); // 2
  await g.tapCard(2); // 3
  await g.tapCard(3); // 4
  await g.untilStep('endure');
  await g.mash(60, 120);
  await g.waitMission();
  await g.tapStone(await g.missionAnswer());
  await g.untilStep('solve');
}

test.describe('1-4 마녀와 용', () => {
  test('카드·연타·미션 → 엉뚱한 답 4개 → 얼음사탕(정답) → 끝', async ({ g }) => {
    await g.open();
    await g.startScene(1);
    await throughBattle(g);
    const before = await g.events();
    expect(before.find((e) => e.ev === 'cards')).toMatchObject({ picked: [2, 3, 4], right: true });
    expect(before.find((e) => e.ev === 'mash')).toBeTruthy();
    // 미션 셔플: 문제는 무작위지만 화면 불꽃 수가 문제와 같다 (흐린 것 = 막은 불꽃)
    const start = before.find((e) => e.ev === 'mission_start');
    expect(Number(start?.a) - Number(start?.b)).toBe(Number(start?.answer));
    expect(before.find((e) => e.ev === 'mission')).toMatchObject({
      picked: start?.answer,
      right: true,
    });

    await g.tapObj('basket'); // 숨은 케이크 줍기
    await g.idle();
    await g.use('fan', 'dragon_mouth');
    await g.use('cake', 'fountain_lever');
    await g.use('ice_candy', 'witch');
    await g.use('blindfold', 'witch');
    await g.use('ice_candy', 'dragon_mouth');
    expect(await g.attempts()).toEqual([
      { result: 'silly', answer: 'sil_fire_crown' },
      { result: 'silly', answer: 'sil_cream_fountain' },
      { result: 'silly', answer: 'sil_snowman_hat' },
      { result: 'silly', answer: 'sil_witch_flowers' },
      { result: 'correct', answer: 'ans_snow' },
    ]);
    await g.untilEnd();
    expect((await g.events()).find((e) => e.ev === 'scene_end')).toMatchObject({
      answer: 'ans_snow',
    });
    g.expectClean();
  });

  test('눈가리개로 숨바꼭질(정답)', async ({ g }) => {
    await g.open();
    await g.startScene(1);
    await throughBattle(g);
    await g.use('blindfold', 'dragon');
    expect((await g.attempts()).at(-1)).toEqual({ result: 'correct', answer: 'ans_hide_seek' });
    await g.untilEnd();
    g.expectClean();
  });

  test('맨손으로 분수 레버 → 물 커튼(정답)', async ({ g }) => {
    await g.open();
    await g.startScene(1);
    await throughBattle(g);
    await g.use(null, 'fountain_lever');
    expect((await g.attempts()).at(-1)).toEqual({ result: 'correct', answer: 'ans_water_curtain' });
    await g.untilEnd();
    g.expectClean();
  });

  test('바구니에서 케이크를 찾아 용에게(숨은 정답)', async ({ g }) => {
    await g.open();
    await g.startScene(1);
    await throughBattle(g);
    await g.tapObj('basket');
    await g.idle();
    await g.use('cake', 'dragon');
    expect((await g.attempts()).at(-1)).toEqual({ result: 'hidden', answer: 'ans_cake' });
    await g.untilEnd();
    expect((await g.events()).find((e) => e.ev === 'scene_end')).toMatchObject({
      answer: 'ans_cake',
    });
    g.expectClean();
  });
});
