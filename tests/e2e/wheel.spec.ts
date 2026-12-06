import { expect, type Page } from '@playwright/test';
import { type LoggedEvent, test } from './game';

const said = (ev: LoggedEvent[]) => ev.filter((e) => e.ev === 'line').map((e) => String(e.id));

/**
 * 기울기 센서 흉내: 0.1초마다 deviceorientation 사건을 보낸다 (gamma = window.__tiltG).
 * 시험용 크롬은 화면 방향이 0°라 좌우 기울기 = gamma (src/logic/tilt.ts screenTilt)
 */
async function pumpTilt(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __tiltG: number };
    w.__tiltG = 0;
    window.setInterval(() => {
      window.dispatchEvent(
        new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: 0, gamma: w.__tiltG }),
      );
    }, 100);
  });
}
async function tiltTo(page: Page, deg: number): Promise<void> {
  await page.evaluate((d) => {
    (window as unknown as { __tiltG: number }).__tiltG = d;
  }, deg);
}

/**
 * 1-3 물레 방 (기획안 v0.18, design/story-ch01.md 10절): 정답 3개(기울여 실뭉치로 감기·창문 바람·
 * 손전등으로 실 끝) + 숨은 정답(실패 뒤 오르골 → 물레 자장가) + 엉뚱한 답 4개 + 너무 세게 + 색 고르기 미션
 */
test.describe('1-3 물레 방', () => {
  test('기울이기 시범 → 너무 세게(실뭉치 모자) → 기울여 굴려 감기(정답) → 색 미션 맞힘', async ({
    g,
    page,
  }) => {
    await g.open();
    await pumpTilt(page);
    // 기울이기 시범은 처음 한 번 (나머지 시범은 이 장면에 없음)
    await g.startPlace(3, { demos: true });
    await g.untilStep('solve', { demos: true });
    await g.noTimedDemos();
    let ev = await g.events();
    expect(ev.some((e) => e.ev === 'demo' && e.kind === 'tilt' && e.state === 'end')).toBe(true);
    expect(said(ev)).toContain('vo_ch01_s3_demo_tilt');
    await g.waitEvent("(e) => e.ev === 'tilt' && e.mode === 'sensor'");

    // 너무 세게: 실뭉치가 주인공 머리 위로 (답 아님), 기울기를 돌려야 다시
    await tiltTo(page, 45);
    await g.waitEvent("(e) => e.ev === 'tilt' && e.strong === true");
    await g.idle();
    await tiltTo(page, 0);
    await page.waitForTimeout(400);
    // 오른쪽으로 기울이면 실뭉치가 굴러가 엉킨 실에 닿음
    await tiltTo(page, 20);
    await g.waitEvent("(e) => e.ev === 'attempt' && e.answer === 'ans_roll'");
    await tiltTo(page, 0);
    ev = await g.events();
    expect(said(ev)).toContain('vo_ch01_s3_silly_hat');
    expect(ev.find((e) => e.ev === 'attempt' && e.answer === 'ans_roll')).toMatchObject({
      tool: 'roll',
      target: 'web',
      result: 'correct',
    });

    await g.waitMission();
    const asked = await g.missionChoice();
    await g.tapChoice(asked);
    await g.untilEnd();
    ev = await g.events();
    expect(ev.find((e) => e.ev === 'mission')).toMatchObject({ picked: asked, right: true });
    expect(said(ev)).toContain(`vo_ch01_s3_mission_right_${asked}`);
    expect(ev.find((e) => e.ev === 'scene_end')).toMatchObject({ answer: 'ans_roll' });
    g.expectClean();
  });

  test('센서 없음 → 끌어 굴리기 안내 → 엉뚱 3개 → 실뭉치를 끌어 감기(정답) → 미션 틀리면 부기가 가리킴', async ({
    g,
  }) => {
    await g.open();
    await g.startPlace(3);
    await g.untilStep('solve');
    // 센서 신호가 없으면 끌어 굴리기로 바뀌고 한 번 안내
    await g.waitEvent("(e) => e.ev === 'tilt' && e.mode === 'drag'");
    await g.waitEvent("(e) => e.ev === 'line' && e.id === 'vo_ch01_s3_drag_roll'");
    await g.use('broom', 'web');
    await g.use('scissors', 'web');
    await g.use('flashlight', 'wheel');
    const ball = await g.objPos('yarnball');
    const web = await g.objPos('web');
    await g.dragPoints(ball, { x: web.x - 60, y: ball.y });
    await g.idle();
    expect(await g.attempts()).toEqual([
      { result: 'silly', answer: 'sil_broom_fuzz' },
      { result: 'silly', answer: 'sil_scissors_noodles' },
      { result: 'silly', answer: 'sil_flash_shadow' },
      { result: 'correct', answer: 'ans_roll' },
    ]);

    await g.waitMission();
    const asked = await g.missionChoice();
    const wrong = ['red', 'blue', 'yellow'].find((c) => c !== asked) ?? 'red';
    await g.tapChoice(wrong);
    await g.untilEnd();
    const ev = await g.events();
    const picks = ev.filter((e) => e.ev === 'mission');
    expect(picks[0]).toMatchObject({ picked: wrong, right: false });
    expect(picks[1]).toMatchObject({ picked: asked, right: true, helped: true });
    expect(ev.find((e) => e.ev === 'scene_end')).toMatchObject({ answer: 'ans_roll' });
    g.expectClean();
  });

  test('실뭉치 데굴(단서) → 창문을 맨손으로 열기(정답)', async ({ g }) => {
    await g.open();
    await g.startPlace(3);
    await g.untilStep('solve');
    await g.use(null, 'yarnball');
    await g.use(null, 'window');
    expect(await g.attempts()).toEqual([
      { result: 'bare_hand', answer: undefined },
      { result: 'correct', answer: 'ans_wind' },
    ]);
    expect(said(await g.events())).toContain('vo_ch01_s3_bare_yarn');
    await g.waitMission();
    await g.tapChoice(await g.missionChoice());
    await g.untilEnd();
    expect((await g.events()).find((e) => e.ev === 'scene_end')).toMatchObject({
      answer: 'ans_wind',
    });
    g.expectClean();
  });

  test('어두운 구석(단서) → 손전등으로 실 끝 찾기(정답, 끌어다 놓기)', async ({ g }) => {
    await g.open();
    await g.startPlace(3);
    await g.untilStep('solve');
    await g.use(null, 'thread_end');
    await g.dragTool('flashlight', await g.objPos('thread_end'));
    await g.idle();
    expect(await g.attempts()).toEqual([
      { result: 'bare_hand', answer: undefined },
      { result: 'correct', answer: 'ans_end' },
    ]);
    expect(said(await g.events())).toContain('vo_ch01_s3_bare_corner');
    await g.waitMission();
    await g.tapChoice(await g.missionChoice());
    await g.untilEnd();
    expect((await g.events()).find((e) => e.ev === 'scene_end')).toMatchObject({
      answer: 'ans_end',
    });
    g.expectClean();
  });

  test('실패에서 오르골 줍기 → 창문(엉뚱) → 물레 두 번(삐걱 단서) → 자장가(숨은 정답, 물레가 멈춤)', async ({
    g,
    page,
  }) => {
    await g.open();
    await g.startPlace(3);
    await g.untilStep('solve');
    await g.tapObj('spool');
    await g.idle();
    await g.use('music_box', 'window');
    await g.use(null, 'wheel');
    await g.use(null, 'wheel');
    await g.use('music_box', 'wheel');
    expect(await g.attempts()).toEqual([
      { result: 'silly', answer: 'sil_music_birds' },
      { result: 'bare_hand', answer: undefined },
      { result: 'bare_hand', answer: undefined },
      { result: 'hidden', answer: 'ans_lullaby' },
    ]);
    const ev = await g.events();
    expect(ev.find((e) => e.ev === 'pickup')).toMatchObject({ tool: 'music_box', spot: 'spool' });
    expect(said(ev)).toContain('vo_ch01_s3_bare_wheel_2');
    // 멈춘 장면에서도 돌던 바퀴가 멈춤 (restless → stop)
    const spinning = await page.evaluate(() =>
      (
        window as unknown as {
          __ftr: {
            game: {
              scene: { getScene(k: string): { view: { restless: Map<string, unknown> } } };
            };
          };
        }
      ).__ftr.game.scene
        .getScene('scene')
        .view.restless.has('wheel_spin'),
    );
    expect(spinning).toBe(false);
    await g.waitMission();
    await g.tapChoice(await g.missionChoice());
    await g.untilEnd();
    expect((await g.events()).find((e) => e.ev === 'scene_end')).toMatchObject({
      answer: 'ans_lullaby',
    });
    g.expectClean();
  });
});
