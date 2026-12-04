import { expect } from '@playwright/test';
import { test } from './game';

/**
 * 완료 기준 "아무것도 누르지 않으면 15·30·45초에 힌트가 단계별로 나온다" +
 * 지시서 "장난 포인트 탭은 힌트 타이머를 리셋하지 않는다" +
 * 하늘 받침은 힌트 1단계 때 나타나고, 1단계 혼잣말이 나온다 (PR-A1) +
 * (v0.15) 가방을 안 쓰면 8초에 조작 힌트(0단계: 손가락이 가방 톡톡), 정답 힌트는 그 뒤부터 15·30·45초
 */
test('8초 조작 힌트 → 15·30·45초 정답 힌트, 장난을 쳐도 시계는 그대로', async ({ g, page }) => {
  await g.open();
  await g.startScene(0);
  await g.untilStep('solve');
  // 시각은 게임 안에서 사건이 일어난 순간(_ms)으로 잰다 — 느린 시험 컴퓨터에서 늦게 알아채도 정확하게
  const t0 = Date.now();
  let pranked = 0;
  // 하늘 받침은 처음엔 숨김 → 힌트 1단계 때 희미하게 (형 결정 2026-12-04)
  const anchorsShown = () =>
    page.evaluate(
      () =>
        (
          window as unknown as {
            __ftr: {
              game: { scene: { getScene(k: string): { view?: { anchorsShown?: boolean } } } };
            };
          }
        ).__ftr.game.scene.getScene('scene').view?.anchorsShown === true,
    );
  expect(await anchorsShown()).toBe(false);
  const stageAt = async (): Promise<Map<number, number>> => {
    const events = await g.events();
    const start = events.find((e) => e.ev === 'step' && e.step === 'solve' && e.state === 'start');
    const at = new Map<number, number>();
    for (const e of events) {
      if (e.ev === 'hint' && typeof e.stage === 'number' && !at.has(e.stage)) {
        at.set(e.stage, (Number(e._ms) - Number(start?._ms)) / 1000);
      }
    }
    return at;
  };
  while ((await stageAt()).size < 4 && Date.now() - t0 < 180_000) {
    const elapsed = (Date.now() - t0) / 1000;
    // 8초·22초쯤 장난 포인트를 누른다 (의미 있는 입력이 아님 → 힌트 시계 그대로)
    if ((pranked === 0 && elapsed > 8) || (pranked === 1 && elapsed > 22)) {
      await g.tapObj(pranked === 0 ? 'sleepy_snail' : 'humming_bee');
      pranked++;
    }
    await page.waitForTimeout(250);
  }
  const seen = await stageAt();
  expect(pranked).toBe(2);
  // 연출 중에는 힌트 시계가 멈추므로(장난은 연출로 치지 않음) ±2초 여유면 충분
  // 0단계(조작 힌트) 8초 → 그 뒤부터 15·30·45초 = 23·38·53초 (story-ch01 7절)
  for (const [stage, sec] of [
    [0, 8],
    [1, 8 + 15],
    [2, 8 + 30],
    [3, 8 + 45],
  ] as const) {
    expect(seen.get(stage), `힌트 ${stage}단계`).toBeGreaterThan(sec - 2);
    expect(seen.get(stage), `힌트 ${stage}단계`).toBeLessThan(sec + 2);
  }
  expect((await g.events()).some((e) => e.ev === 'line' && e.id === 'vo_common_nudge_bag')).toBe(
    true,
  );
  expect((await g.events()).filter((e) => e.ev === 'prank')).toHaveLength(2);
  expect(await anchorsShown()).toBe(true);
  expect((await g.events()).some((e) => e.ev === 'line' && e.id === 'vo_ch01_s2_hint_1')).toBe(
    true,
  );
  g.expectClean();
});
