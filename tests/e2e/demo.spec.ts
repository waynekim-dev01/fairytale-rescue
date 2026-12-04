import { expect } from '@playwright/test';
import { type LoggedEvent, test } from './game';

type W = { __ftr: { game: { scene: { isActive(k: string): boolean } }; log: LoggedEvent[] } };

/**
 * 시범이 들어간 장면 열기는 GitHub 시험 컴퓨터에서 몇 분 걸린다 (게임 속 움직임이 수십 배 느림 —
 * 끝 그림 가리키기 약 1분, 가방 시범 약 1분 반). 그래서 이 시험은 기다림을 길게 잡는다.
 */
const SLOW_MS = 600_000;

const lineIds = (ev: LoggedEvent[]) => ev.filter((e) => e.ev === 'line').map((e) => String(e.id));

/**
 * 처음 한 번 시범 (기획안 v0.15, design/story-ch01.md 7절 "처음 한 번만 하는 시범") + 끝 그림·부기 첫 누르기
 */
test.describe('시범과 끝 그림', () => {
  test('가방 시범은 처음 들어간 장면에서 한 번 (다시 들어가면 없음), 부기를 처음 누르면 끝 그림', async ({
    g,
    page,
  }) => {
    await g.open();
    await g.startScene(0, { demos: true });
    await g.untilStep('solve', { demos: true, waitMs: SLOW_MS });
    const ev = await g.events();
    const said = lineIds(ev);
    // 여는 순서: 이어 말하기 → 끝 그림 → 가방 시범 → 문제 (R1)
    const order = [
      'vo_ch01_s2_intro',
      'vo_ch01_s2_goal',
      'vo_common_demo_watch',
      'vo_ch01_s2_silly_grow',
      'vo_common_demo_turn',
      'vo_ch01_s2_problem',
    ].map((id) => said.indexOf(id));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(ev.filter((e) => e.ev === 'demo').map((e) => `${e.kind}:${e.state}`)).toEqual([
      'bag:start',
      'bag:end',
    ]);
    // 시범의 반응은 아이의 시도로 세지 않는다
    expect(await g.attempts()).toEqual([]);

    // 부기를 처음 누르면 끝 그림 대사 (v0.15)
    const before = said.filter((id) => id === 'vo_ch01_s2_goal').length;
    const boogi = await page.evaluate(() => {
      const s = (
        window as unknown as {
          __ftr: {
            game: { scene: { getScene(k: string): { view: { boogi: { x: number; y: number } } } } };
          };
        }
      ).__ftr.game.scene.getScene('scene');
      return { x: s.view.boogi.x, y: s.view.boogi.y };
    });
    await g.tapAt(boogi.x, boogi.y);
    await expect
      .poll(async () => lineIds(await g.events()).filter((id) => id === 'vo_ch01_s2_goal').length, {
        timeout: 180_000,
      })
      .toBe(before + 1);

    // 지도로 나갔다가 다시 들어오면 가방 시범은 없다 (저장에 봤음)
    await g.tapAt(40 * 2 + 140 * 1.5, 40 + 70);
    await page.waitForFunction(
      () => (window as unknown as W).__ftr.game.scene.isActive('map'),
      null,
      {
        timeout: 180_000,
      },
    );
    await page.waitForTimeout(500);
    await g.tapPlace(2);
    await page.waitForFunction(
      () => (window as unknown as W).__ftr.log.filter((e) => e.ev === 'scene_start').length === 2,
      null,
      { timeout: 180_000 },
    );
    await g.untilStep('solve', { waitMs: SLOW_MS });
    const all = await g.events();
    expect(
      all.filter((e) => e.ev === 'demo' && e.kind === 'bag' && e.state === 'start'),
    ).toHaveLength(1);
    g.expectClean();
  });

  test('합치기 시범(가위·장갑을 써 본 뒤)과 그리기 시범(엉뚱한 반응 2번 뒤)', async ({ g }) => {
    await g.open();
    await g.startScene(0, { demos: true });
    await g.untilStep('solve', { demos: true, waitMs: SLOW_MS });
    await g.use('scissors', 'thorn_wall');
    await g.use('glove', 'thorn_wall');
    await expect
      .poll(
        async () =>
          (await g.events()).filter((e) => e.ev === 'demo' && e.state === 'end').map((e) => e.kind),
        { timeout: SLOW_MS },
      )
      .toEqual(['bag', 'combine', 'draw']);
    const ev = await g.events();
    const said = lineIds(ev);
    expect(said).toContain('vo_common_combine_tip');
    expect(said).toContain('vo_common_combine_try');
    expect(said).toContain('vo_ch01_s2_demo');
    // 합치기 시범은 가방을 바꾸지 않는다 (당근·물뿌리개 그대로, 냄비 사건 없음)
    expect(ev.filter((e) => e.ev === 'pot')).toEqual([]);
    await g.toolPos('carrot');
    await g.toolPos('watering_can');
    expect((await g.attempts()).map((a) => a.answer)).toEqual([
      'sil_scissors_thorns',
      'sil_glove_thorns',
    ]);
    g.expectClean();
  });
});
