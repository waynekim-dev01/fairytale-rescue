import { expect, test } from '@playwright/test';
import { Game } from './game';

/** 화면 크기가 달라도 16:10이 지켜진다 (남는 곳은 검은 띠). 바깥 주소 요청 0건 (설계안 12절) */
const SIZES: [number, number][] = [
  [2560, 1600],
  [1280, 800],
  [1920, 1200],
  [1280, 1000], // 16:10이 아닌 화면: 위아래에 띠
];

for (const [w, h] of SIZES) {
  test(`${w}×${h} 화면에서 16:10`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: w, height: h } });
    const page = await context.newPage();
    const g = new Game(page);
    await g.open();
    const box = await page.locator('canvas').boundingBox();
    expect(box).not.toBeNull();
    if (!box) return;
    expect(box.width / box.height).toBeCloseTo(1.6, 2);
    expect(box.width).toBeLessThanOrEqual(w + 1);
    expect(box.height).toBeLessThanOrEqual(h + 1);
    // 어느 한쪽은 화면에 꽉 찬다
    expect(Math.max(box.width / w, box.height / h)).toBeGreaterThan(0.99);
    g.expectClean();
    await context.close();
  });
}
