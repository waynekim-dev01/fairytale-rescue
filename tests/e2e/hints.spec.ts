import { expect, test } from '@playwright/test';
import { Game } from './game';

/**
 * 완료 기준 "아무것도 누르지 않으면 15·30·45초에 힌트가 단계별로 나온다" +
 * 지시서 "장난 포인트 탭은 힌트 타이머를 리셋하지 않는다"
 */
test('15·30·45초 힌트, 장난을 쳐도 시계는 그대로', async ({ page }) => {
  const g = new Game(page);
  await g.open();
  await g.startScene(0);
  await g.untilStep('solve');
  const t0 = Date.now();
  const seen = new Map<number, number>();
  let pranked = 0;
  while (seen.size < 3 && Date.now() - t0 < 60_000) {
    const elapsed = (Date.now() - t0) / 1000;
    // 8초·22초쯤 장난 포인트를 누른다 (의미 있는 입력이 아님)
    if ((pranked === 0 && elapsed > 8) || (pranked === 1 && elapsed > 22)) {
      await g.tapObj(pranked === 0 ? 'sleepy_snail' : 'humming_bee');
      pranked++;
    }
    for (const e of await g.events()) {
      if (e.ev === 'hint' && typeof e.stage === 'number' && !seen.has(e.stage)) {
        seen.set(e.stage, (Date.now() - t0) / 1000);
      }
    }
    await page.waitForTimeout(250);
  }
  expect(pranked).toBe(2);
  // 시험 브라우저는 느려서 ±3초 여유
  expect(seen.get(1)).toBeGreaterThan(14 - 3);
  expect(seen.get(1)).toBeLessThan(15 + 3);
  expect(seen.get(2)).toBeGreaterThan(30 - 3);
  expect(seen.get(2)).toBeLessThan(30 + 3);
  expect(seen.get(3)).toBeGreaterThan(45 - 3);
  expect(seen.get(3)).toBeLessThan(45 + 3);
  expect((await g.events()).filter((e) => e.ev === 'prank')).toHaveLength(2);
  g.expectClean();
});
