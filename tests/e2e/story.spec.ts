import { expect } from '@playwright/test';
import { type Game, test } from './game';

type W = {
  __ftr: { game: { scene: { isActive(k: string): boolean } }; log: { ev: string }[] };
};

const active = (g: Game, key: string) =>
  g.page.waitForFunction((k) => (window as unknown as W).__ftr.game.scene.isActive(k), key, {
    timeout: 180_000,
  });

/**
 * 프롤로그 (PR-A2, 기획안 v0.14): 처음 켤 때 한 번만 → 닫힌 책을 콕 → 펼친 책 → 지도.
 * 두 번째 시작부터는 바로 지도, 지도의 이야기 버튼으로 다시 보기.
 */
test('처음 켜면 프롤로그: 책을 콕 누르면 열리고 지도로, 다음엔 바로 지도 + 이야기 버튼', async ({
  g,
}) => {
  await g.open();
  await g.tapAt(1280, 960);
  await active(g, 'story');
  // "이 책을 콕 눌러 볼래?"가 나온 뒤 책을 누른다 (그 전 대사는 탭으로 넘김)
  await g.page.waitForFunction(
    () =>
      (window as unknown as { __ftr: { log: { ev: string; id?: string }[] } }).__ftr.log.some(
        (e) => e.ev === 'line' && e.id === 'vo_ch01_s0_tap_book',
      ),
    null,
    { timeout: 180_000 },
  );
  await g.tapAt(1110, 880);
  // 남은 대사는 빈 곳을 탭해 넘기며 지도까지
  const deadline = Date.now() + 180_000;
  while (
    !(await g.page.evaluate(() => (window as unknown as W).__ftr.game.scene.isActive('map'))) &&
    Date.now() < deadline
  ) {
    await g.tapAt(2400, 1450);
    await g.page.waitForTimeout(600);
  }
  await active(g, 'map');
  const ev = await g.events();
  expect(ev.find((e) => e.ev === 'tap_go')).toMatchObject({ target: 'book' });
  const end = ev.findIndex((e) => e.ev === 'story_end');
  expect(ev[end]).toMatchObject({ id: 'ch01_s0_prologue' });
  const inStory = ev
    .slice(0, end)
    .filter((e) => e.ev === 'line')
    .map((e) => e.id);
  expect(inStory).toContain('vo_ch01_s0_witch');
  expect(inStory.at(-1)).toBe('vo_ch01_s0_go');
  // 지도를 처음 보면 지도 대사 (PR-A2)
  await g.page.waitForFunction(
    () =>
      (window as unknown as { __ftr: { log: { ev: string; id?: string }[] } }).__ftr.log.some(
        (e) => e.ev === 'line' && e.id === 'vo_common_map_first',
      ),
    null,
    { timeout: 180_000 },
  );

  // 시작 화면으로 돌아가 다시 시작하면 프롤로그 없이 바로 지도
  await g.tapAt(115, 115);
  await active(g, 'start');
  await g.tapAt(1280, 960);
  await active(g, 'map');
  expect((await g.events()).filter((e) => e.ev === 'story_start')).toHaveLength(1);

  // 지도의 이야기 버튼(처음으로 옆) → 프롤로그 다시
  await g.tapAt(40 + 75 + 150 + 40, 40 + 75);
  await active(g, 'story');
  g.expectClean();
});
