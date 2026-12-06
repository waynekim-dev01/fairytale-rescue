import { readFileSync } from 'node:fs';
import { expect } from '@playwright/test';
import { test } from './game';

/** 1-2 가시덤불: 정답 3개(두더지·큰 가위·무지개 다리) + 숨은 정답(반창고) + 엉뚱한 답 4개 */
test.describe('1-2 가시덤불', () => {
  test('맨손 → 엉뚱한 답 4개 → 두더지 땅굴(정답) → 미션 → 끝 → 기록 내려받기', async ({
    g,
    page,
  }) => {
    await g.open();
    await g.startScene(0);
    await g.untilStep('solve');

    await g.use(null, 'thorn_wall');
    await g.use(null, 'thorn_wall');
    await g.use('carrot', 'thorn_wall');
    await g.use('watering_can', 'thorn_wall');
    await g.use('scissors', 'thorn_wall');
    await g.tapObj('grass_tuft'); // 숨은 반창고 줍기
    await g.idle();
    await g.use('bandage', 'mole_hole');
    await g.use('carrot', 'mole_hole');
    expect(await g.attempts()).toEqual([
      { result: 'bare_hand', answer: undefined },
      { result: 'bare_hand', answer: undefined },
      { result: 'silly', answer: 'sil_carrot_thorns' },
      { result: 'silly', answer: 'sil_water_thorns' },
      { result: 'silly', answer: 'sil_scissors_thorns' },
      { result: 'silly', answer: 'sil_bandage_mole' },
      { result: 'correct', answer: 'ans_mole' },
    ]);

    await g.waitMission();
    const answer = await g.missionAnswer();
    await g.tapStone(answer);
    await g.untilEnd();
    const events = await g.events();
    expect(events.find((e) => e.ev === 'pickup')).toMatchObject({ tool: 'bandage' });
    expect(events.find((e) => e.ev === 'mission')).toMatchObject({ picked: answer, right: true });
    expect(events.find((e) => e.ev === 'mission_end')).toBeTruthy();
    expect(events.find((e) => e.ev === 'scene_end')).toMatchObject({ answer: 'ans_mole' });

    // 끝 화면 "지도로" → 1-2가 깸 + 도장 1개 → 지도 "처음으로" → 형 메뉴(왼쪽 위 3초) → 기록 내려받기
    await g.tapAt(1640, 1152);
    await page.waitForFunction(() =>
      (
        window as unknown as { __ftr: { game: { scene: { isActive(k: string): boolean } } } }
      ).__ftr.game.scene.isActive('map'),
    );
    expect(await g.placeInfo(2)).toEqual({ state: 'cleared', stamps: 1 });
    // 장면 → 끝 화면은 짧게 흐려졌다 나타남, 끝 화면 → 지도는 책장을 거꾸로 (기획안 v0.19)
    const turns = (await g.events()).filter((e) => e.ev === 'transition' && e.state === 'start');
    expect(turns.map((e) => `${e.to}:${e.kind}:${e.dir}`)).toEqual(
      expect.arrayContaining(['end:fade:forward', 'map:page:back']),
    );
    // 끝 화면 그림 버튼은 부기가 말로 알려 준 뒤 넘어감 (그림 3차)
    expect((await g.events()).some((e) => e.ev === 'line' && e.id === 'vo_common_btn_map')).toBe(
      true,
    );
    await g.tapAt(115, 115);
    await page.waitForFunction(() =>
      (
        window as unknown as { __ftr: { game: { scene: { isActive(k: string): boolean } } } }
      ).__ftr.game.scene.isActive('start'),
    );
    await page.waitForTimeout(500);
    const [cx, cy] = await g.toScreen(30, 30);
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.waitForTimeout(3400);
    await page.mouse.up();
    await page.waitForTimeout(800);
    // 형 메뉴 "기록 내려받기" 버튼 자리 (dev-menu.ts: 왼쪽 열, 셋째 줄 = 화면 높이 42%)
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      g.tapAt(2560 * 0.33, 1600 * 0.42),
    ]);
    expect(download.suggestedFilename()).toMatch(/^ftr-log-\d{4}-\d{2}-\d{2}\.json$/);
    const file = await download.path();
    const bundle = JSON.parse(readFileSync(file, 'utf8')) as {
      logs: { events: { ev: string; answer?: string; dur_sec?: number; solve_sec?: number }[] }[];
    };
    const end = bundle.logs.flatMap((l) => l.events).find((e) => e.ev === 'scene_end');
    expect(end?.answer).toBe('ans_mole');
    expect(end?.dur_sec).toBeGreaterThan(0);
    // 푸는 시간(조작하는 단계만)은 전체 시간보다 짧다 — 대사·연출이 빠짐 (기획안 v0.13)
    expect(end?.solve_sec).toBeGreaterThan(0);
    expect(end?.solve_sec).toBeLessThan(end?.dur_sec ?? 0);
    g.expectClean();
  });

  test('장갑 + 가위를 냄비에 → 큰 가위(정답), 미션은 틀려도 같이 세고 진행', async ({ g }) => {
    await g.open();
    await g.startScene(0);
    await g.untilStep('solve');
    await g.tapTool('glove');
    await g.tapPot();
    await g.tapTool('scissors');
    await g.tapPot();
    await g.idle();
    await g.use('big_scissors', 'thorn_wall');
    const events = await g.events();
    expect(events.find((e) => e.ev === 'pot' && e.result === 'made:big_scissors')).toBeTruthy();
    expect((await g.attempts()).at(-1)).toEqual({ result: 'correct', answer: 'ans_cut' });

    await g.waitMission();
    // 틀린 돌을 골라도 부기가 같이 세고(숫자 조각) 그대로 진행
    const right = await g.missionAnswer();
    const wrong = right === 9 ? 1 : right + 1;
    await g.tapStone(wrong);
    await g.untilEnd();
    const after = await g.events();
    expect(after.find((e) => e.ev === 'mission')).toMatchObject({ picked: wrong, right: false });
    expect(after.some((e) => e.ev === 'line' && e.id === 'vo_common_count_start')).toBe(true);
    expect(after.some((e) => e.ev === 'line' && e.id === 'vo_num_1')).toBe(true);
    expect(after.find((e) => e.ev === 'scene_end')).toMatchObject({ answer: 'ans_cut' });
    g.expectClean();
  });

  test('덤불 위로 선을 이어 무지개 다리(정답)', async ({ g }) => {
    await g.open();
    await g.startScene(0);
    await g.untilStep('solve');
    // 받침: 앞쪽 길(744, 1168) → 성 아래 언덕길(748, 364) — design/story-ch01.md 3절
    await g.draw([
      [744, 1168],
      [640, 980],
      [600, 760],
      [660, 540],
      [748, 364],
    ]);
    await g.idle();
    const events = await g.events();
    expect(events.find((e) => e.ev === 'draw')).toMatchObject({ connected: 'sky_anchor' });
    expect((await g.attempts()).at(-1)).toEqual({ result: 'correct', answer: 'ans_bridge' });
    await g.waitMission();
    await g.tapStone(await g.missionAnswer());
    await g.untilEnd();
    expect((await g.events()).find((e) => e.ev === 'scene_end')).toMatchObject({
      answer: 'ans_bridge',
    });
    g.expectClean();
  });

  test('연출 중에 덤불을 마구 눌러도 멈추지 않음 → 반창고(숨은 정답)', async ({ g }) => {
    await g.open();
    await g.startScene(0);
    await g.untilStep('solve');
    // 13단계에서 찾은 버그: 연출 중 같은 대상을 누르면 앞 움직임이 지워져 게임이 "연출 중"에 갇혔다
    await g.tapTool('carrot');
    await g.tapObj('thorn_wall');
    for (let i = 0; i < 4; i++) await g.tapObj('thorn_wall');
    await g.idle();
    await g.tapObj('grass_tuft');
    await g.idle();
    await g.use('bandage', 'thorn_wall');
    expect((await g.attempts()).at(-1)).toEqual({ result: 'hidden', answer: 'ans_bandage' });
    await g.waitMission();
    await g.tapStone(await g.missionAnswer());
    await g.untilEnd();
    expect((await g.events()).find((e) => e.ev === 'scene_end')).toMatchObject({
      answer: 'ans_bandage',
    });
    g.expectClean();
  });
});
