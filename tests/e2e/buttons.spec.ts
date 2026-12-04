import { expect } from '@playwright/test';
import { test } from './game';

type W = { __ftr: { game: { scene: { isActive(k: string): boolean } } } };

/**
 * 장면 왼쪽 위 버튼 (그림 3차, 기획안 8장 아이 화면 버튼 — 형 결정 2026-12-04):
 * 귀 = 다시 듣기 (푸는 단계면 끝 그림 — v0.15), 지도 = 부기가 "지도로 가자!" 한 뒤 지도로 (진행 저장 안 함)
 */
test('다시 듣기는 마지막 안내 대사를 다시, 지도로는 부기 말 뒤 지도로 나감', async ({ g }) => {
  await g.open();
  await g.startScene(0);
  await g.page.waitForFunction(
    () =>
      (window as unknown as { __ftr: { log: { ev: string; id?: string }[] } }).__ftr.log.some(
        (e) => e.ev === 'line' && e.id === 'vo_ch01_s2_problem',
      ),
    null,
    // 끝 그림(부기가 성을 가리킴)이 GitHub 시험 컴퓨터에서 1분쯤 걸려서 넉넉히
    { timeout: 360_000 },
  );
  // 귀 버튼 (왼쪽 위 첫째 칸: 여백 40 + 버튼 140의 반)
  await g.tapAt(40 + 70, 40 + 70);
  await expect
    .poll(async () => (await g.events()).find((e) => e.ev === 'listen'), { timeout: 30_000 })
    .toBeTruthy();
  const listen = (await g.events()).find((e) => e.ev === 'listen');
  // 푸는 단계면 끝 그림(목적지) 대사, 그 전이면 마지막 안내 대사 (기획안 v0.15)
  expect(String(listen?.id)).toMatch(/^vo_ch01_s2_(intro|intro_why|goal|problem)$/);
  // 다시 말한 대사가 귀 버튼 뒤에 한 번 더 나옴
  await expect
    .poll(
      async () => {
        const ev = await g.events();
        const at = ev.findIndex((e) => e.ev === 'listen');
        return ev.slice(at + 1).some((e) => e.ev === 'line' && e.id === listen?.id);
      },
      { timeout: 30_000 },
    )
    .toBe(true);

  // 지도로 버튼 (둘째 칸)
  await g.tapAt(40 * 2 + 140 * 1.5, 40 + 70);
  await g.page.waitForFunction(
    () => (window as unknown as W).__ftr.game.scene.isActive('map'),
    null,
    { timeout: 180_000 },
  );
  const ev = await g.events();
  expect(ev.find((e) => e.ev === 'scene_exit')).toMatchObject({ scene: 'ch01_s2_thorns' });
  expect(ev.some((e) => e.ev === 'line' && e.id === 'vo_common_btn_map')).toBe(true);
  expect(ev.find((e) => e.ev === 'scene_end')).toBeUndefined();
  // 끝까지 안 했으니 1-2는 아직 안 깸
  expect(await g.placeInfo(2)).toEqual({ state: 'open', stamps: 0 });
  g.expectClean();
});
