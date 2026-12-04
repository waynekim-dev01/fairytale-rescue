import { expect } from '@playwright/test';
import { test } from './game';

/**
 * 끌어다 놓기 (기획안 v0.15 R6, 설계안 5-2절 ①): 도구 → 대상 = 쓰기, 도구 → 도구 = 합치기,
 * 빈 곳에 놓으면 가방으로 톡 (실패 아님). 탭-탭과 같은 판정·기록에 via: "drag".
 */
test('끌어다 놓기: 대상에 쓰기 · 도구끼리 합치기 · 빈 곳은 가방으로', async ({ g }) => {
  await g.open();
  await g.startScene(0);
  await g.untilStep('solve');

  // 빈 곳에 놓으면 가방으로 돌아감 — 시도로 치지 않고 도구는 그대로
  const spot = await g.emptySpot();
  await g.dragTool('carrot', spot);
  await g.idle();
  expect(await g.attempts()).toEqual([]);
  await g.toolPos('carrot');

  // 물뿌리개를 덤불에 끌어다 놓기 → 엉뚱한 답 (탭-탭과 같은 판정)
  await g.dragTool('watering_can', await g.objPos('thorn_wall'));
  await g.idle();
  expect((await g.attempts()).at(-1)).toEqual({ result: 'silly', answer: 'sil_water_thorns' });

  // 장갑을 가위 위에 끌어다 놓기 → 큰 가위 (냄비를 거치지 않고 바로 합치기)
  await g.dragTool('glove', await g.toolPos('scissors'));
  await g.idle();
  // 큰 가위를 덤불에 → 정답
  await g.dragTool('big_scissors', await g.objPos('thorn_wall'));
  await g.idle();

  const events = await g.events();
  const drags = events.filter((e) => e.ev === 'drag').map((e) => [e.tool, e.to, e.on]);
  expect(drags).toEqual([
    ['carrot', 'return', null],
    ['watering_can', 'use', 'thorn_wall'],
    ['glove', 'combine', 'scissors'],
    ['big_scissors', 'use', 'thorn_wall'],
  ]);
  expect(events.find((e) => e.ev === 'pot' && e.result === 'made:big_scissors')).toMatchObject({
    via: 'drag',
  });
  expect(events.filter((e) => e.ev === 'attempt').at(-1)).toMatchObject({
    answer: 'ans_cut',
    via: 'drag',
  });
  g.expectClean();
});
