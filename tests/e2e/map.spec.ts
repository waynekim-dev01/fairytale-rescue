import { expect } from '@playwright/test';
import { test } from './game';

/** 챕터 지도 (기획안 v0.12, v0.18 순서대로 열기): 잠긴 장소, 저장된 도장·깬 장소, 옛 저장 변환, 깡충깡충 건너뛰기 */

test('잠긴 장소: 순서대로 열기 — 처음엔 1-1만 열림, 잠긴 곳은 "여긴 아직이야!", 지도에 그대로', async ({
  g,
}) => {
  await g.open();
  await g.openMap();
  expect(await g.placeInfo(1)).toEqual({ state: 'open', stamps: 0 });
  for (const no of [2, 3, 4, 5]) expect((await g.placeInfo(no)).state).toBe('locked');
  await g.tapPlace(3);
  // 진짜 녹음 파일이 들어오면 앞 대사(지도 첫 말)가 끝난 뒤에 말하므로 고정 시간 대신 기다린다
  await expect
    .poll(
      async () =>
        (await g.events()).some((e) => e.ev === 'line' && e.id === 'vo_common_map_locked'),
      { timeout: 8000 },
    )
    .toBe(true);
  const events = await g.events();
  expect(events.find((e) => e.ev === 'map_tap')).toMatchObject({ place: 3, state: 'locked' });
  expect(await g.screen()).toBe('map');
  g.expectClean();
});

test('저장된 진행: 깬 장소·도장이 다시 켜도 남고, 옛 저장(버전 1)은 4로 바뀌며 백업', async ({
  g,
}) => {
  await g.open();
  // 12단계(PR4) 모양의 옛 저장
  await g.seedSave({
    save_version: 1,
    settings: { dev_labels: false, dev_fps: false },
    progress: {},
  });
  await g.page.reload();
  await g.page.waitForFunction(() =>
    (
      window as unknown as { __ftr?: { game: { scene: { isActive(k: string): boolean } } } }
    ).__ftr?.game.scene.isActive('start'),
  );
  const migrated = await g.page.evaluate(
    () =>
      new Promise<{ v: unknown; backup: unknown; labels: unknown }>((resolve) => {
        const req = indexedDB.open('fairytale-rescue', 1);
        req.onsuccess = () => {
          const st = req.result.transaction('kv').objectStore('kv');
          const a = st.get('save');
          const b = st.get('save_backup_v1');
          b.onsuccess = () =>
            resolve({
              v: a.result?.save_version,
              backup: b.result?.save_version,
              labels: a.result?.settings?.dev_label_mode,
            });
        };
      }),
  );
  expect(migrated).toEqual({ v: 5, backup: 1, labels: 'off' });

  // 1-2를 깨고 도장 2개(정답 1 + 숨은 정답 1), 지금 장소 1-2
  await g.seedSave({
    save_version: 2,
    settings: { dev_labels: true, dev_fps: false },
    progress: {
      scenes: { ch01_s2_thorns: { cleared: true, found: ['ans_mole', 'ans_bandage'] } },
      map_here: { ch01: 2 },
    },
  });
  await g.page.reload();
  await g.page.waitForFunction(() =>
    (
      window as unknown as { __ftr?: { game: { scene: { isActive(k: string): boolean } } } }
    ).__ftr?.game.scene.isActive('start'),
  );
  await g.openMap();
  expect(await g.placeInfo(2)).toEqual({ state: 'cleared', stamps: 2 });
  // 순서대로 열기 (v0.18): 1-1을 아직 안 깼으니 1-3·1-4는 잠김, 1-1부터
  expect(await g.placeInfo(1)).toEqual({ state: 'open', stamps: 0 });
  expect(await g.placeInfo(4)).toEqual({ state: 'locked', stamps: 0 });
  g.expectClean();
});

test('1-4를 누르고 뛰는 중에 탭하면 바로 도착해서 장면 시작', async ({ g }) => {
  await g.open();
  await g.clearBefore(4);
  await g.openMap();
  await g.tapPlace(4);
  await g.page.waitForTimeout(150);
  await g.tapAt(1280, 300); // 뛰는 중 탭 → 건너뛰기
  await g.page.waitForFunction(
    () =>
      (
        window as unknown as { __ftr: { game: { scene: { isActive(k: string): boolean } } } }
      ).__ftr.game.scene.isActive('scene'),
    null,
    { timeout: 60_000 },
  );
  expect((await g.events()).find((e) => e.ev === 'scene_start')).toMatchObject({
    scene: 'ch01_s4_dragon',
  });
  // 지도 → 장면은 책장을 앞으로 넘김 (기획안 v0.19), 다 넘긴 뒤에 첫 대사
  await g.settle();
  const ev = await g.events();
  const turned = ev.findIndex(
    (e) => e.ev === 'transition' && e.to === 'scene' && e.state === 'end',
  );
  expect(ev[turned]).toMatchObject({ kind: 'page', dir: 'forward' });
  await expect
    .poll(async () =>
      (await g.events()).some((e) => e.ev === 'line' && e.id === 'vo_ch01_s4_intro'),
    )
    .toBe(true);
  const firstLine = (await g.events()).findIndex(
    (e) => e.ev === 'line' && e.id === 'vo_ch01_s4_intro',
  );
  expect(firstLine).toBeGreaterThan(turned);
  g.expectClean();
});
