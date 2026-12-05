import { expect } from '@playwright/test';
import { type Game, test } from './game';

/** 1-4 마녀와 용: 카드 방패 → 연타 → 뺄셈 미션 → 정답 3개(눈송이·숨바꼭질·물 커튼) + 숨은 정답(케이크) + 엉뚱한 답 4개 */
async function throughBattle(g: Game): Promise<void> {
  await g.untilStep('shield');
  await g.tapCard(1); // 2
  await g.tapCard(2); // 3
  await g.tapCard(3); // 4
  await g.untilStep('endure');
  await g.mash(60, 120);
  await g.waitMission();
  await g.tapStone(await g.missionAnswer());
  await g.untilStep('solve');
}

test.describe('1-4 마녀와 용', () => {
  test('카드·연타·미션 → 엉뚱한 답 4개 → 얼음사탕(정답) → 끝', async ({ g }) => {
    await g.open();
    await g.startScene(1);
    await throughBattle(g);
    const before = await g.events();
    expect(before.find((e) => e.ev === 'cards')).toMatchObject({ picked: [2, 3, 4], right: true });
    expect(before.find((e) => e.ev === 'mash')).toBeTruthy();
    // 미션 셔플: 문제는 무작위지만 화면 불꽃 수가 문제와 같다 (흐린 것 = 막은 불꽃)
    const start = before.find((e) => e.ev === 'mission_start');
    expect(Number(start?.a) - Number(start?.b)).toBe(Number(start?.answer));
    expect(before.find((e) => e.ev === 'mission')).toMatchObject({
      picked: start?.answer,
      right: true,
    });

    await g.tapObj('basket'); // 숨은 케이크 줍기
    await g.idle();
    await g.use('fan', 'dragon_mouth');
    await g.use('cake', 'fountain_lever');
    await g.use('ice_candy', 'witch');
    await g.use('blindfold', 'witch');
    await g.use('ice_candy', 'dragon_mouth');
    expect(await g.attempts()).toEqual([
      { result: 'silly', answer: 'sil_fan_fire' },
      { result: 'silly', answer: 'sil_cake_splash' },
      { result: 'silly', answer: 'sil_candy_shiver' },
      { result: 'silly', answer: 'sil_blind_wobble' },
      { result: 'correct', answer: 'ans_snow' },
    ]);
    await g.untilEnd();
    const after = await g.events();
    expect(after.find((e) => e.ev === 'scene_end')).toMatchObject({ answer: 'ans_snow' });
    // 이야기 (PR-A2): 마녀 시작 대사(마녀 목소리) → … → 초대장 콕 → 기쁜 마녀 대사, 끝 대사는 다음 장소에 맞춤
    const said = after.filter((e) => e.ev === 'line').map((e) => e.id);
    expect(after.find((e) => e.ev === 'line' && e.id === 'vo_ch01_s4_witch_1')).toMatchObject({
      speaker: '마녀',
    });
    expect(after.find((e) => e.ev === 'tap_go')).toMatchObject({ target: 'invite' });
    expect(said.indexOf('vo_ch01_s4_witch_happy')).toBeGreaterThan(
      said.indexOf('vo_ch01_s4_witch_sad'),
    );
    // 앞 장소를 다 깼으니(순서대로 열기, v0.18) 다음 반짝 장소는 1-5 → "공주님 깨우러 가자!"
    expect(after.find((e) => e.ev === 'outro_next')).toMatchObject({
      next: 5,
      line: 'vo_ch01_s4_outro_s5',
    });
    expect(said).toContain('vo_ch01_s4_outro_s5');
    g.expectClean();
  });

  test('다시 할 때: 이야기 대사와 초대장 흐름을 건너뛰고 마녀는 말없이 기쁜 얼굴', async ({
    g,
  }) => {
    await g.open();
    await g.seedSave({
      save_version: 4,
      settings: { dev_label_mode: 'scene', dev_fps: false },
      progress: {
        scenes: { ch01_s4_dragon: { cleared: true, found: ['ans_snow'] } },
        map_here: { ch01: 4 },
        missions: {},
        seen: ['ch01_s0_prologue', 'map:ch01'],
      },
    });
    await g.page.reload();
    await g.startScene(1);
    await throughBattle(g);
    await g.use(null, 'fountain_lever');
    // 정답 뒤 칭찬 대사가 나올 때 마녀 그림이 기쁜 얼굴로 바뀌어 있어야
    await g.page.waitForFunction(
      () =>
        (window as unknown as { __ftr: { log: { ev: string; id?: string }[] } }).__ftr.log.some(
          (e) => e.ev === 'line' && e.id === 'vo_ch01_s4_praise',
        ),
      null,
      { timeout: 180_000 },
    );
    const face = await g.page.evaluate(
      () =>
        (
          window as unknown as {
            __ftr: {
              game: {
                scene: {
                  getScene(k: string): {
                    view: { objects: Map<string, { sprite: { texture: { key: string } } }> };
                  };
                };
              };
            };
          }
        ).__ftr.game.scene
          .getScene('scene')
          .view.objects.get('witch')?.sprite.texture.key,
    );
    expect(face).toBe('ch01_s4_obj_witch_happy');
    await g.untilEnd();
    const ev = await g.events();
    const said = ev.filter((e) => e.ev === 'line').map((e) => e.id);
    // 다시 할 때는 끝 그림 + "뭘로 해 볼까?" (기획안 v0.15 R1) — 도착·마녀 시작 대사와 "어떻게 하지?"는 없음
    expect(said).toContain('vo_ch01_s4_goal');
    expect(said).toContain('vo_common_try');
    expect(said).not.toContain('vo_ch01_s4_intro');
    expect(said).not.toContain('vo_ch01_s4_ask');
    expect(said).not.toContain('vo_ch01_s4_witch_1');
    expect(said).not.toContain('vo_ch01_s4_witch_sad');
    expect(said).not.toContain('vo_ch01_s4_invite_tap');
    expect(ev.find((e) => e.ev === 'tap_go')).toBeUndefined();
    g.expectClean();
  });

  test('눈가리개로 숨바꼭질(정답)', async ({ g }) => {
    await g.open();
    await g.startScene(1);
    await throughBattle(g);
    await g.use('blindfold', 'dragon');
    expect((await g.attempts()).at(-1)).toEqual({ result: 'correct', answer: 'ans_hide_seek' });
    await g.untilEnd();
    g.expectClean();
  });

  test('맨손으로 분수 레버 → 물 커튼(정답)', async ({ g }) => {
    await g.open();
    await g.startScene(1);
    await throughBattle(g);
    await g.use(null, 'fountain_lever');
    expect((await g.attempts()).at(-1)).toEqual({ result: 'correct', answer: 'ans_water_curtain' });
    await g.untilEnd();
    g.expectClean();
  });

  test('바구니에서 케이크를 찾아 용에게(숨은 정답)', async ({ g }) => {
    await g.open();
    await g.startScene(1);
    await throughBattle(g);
    await g.tapObj('basket');
    await g.idle();
    await g.use('cake', 'dragon');
    expect((await g.attempts()).at(-1)).toEqual({ result: 'hidden', answer: 'ans_cake' });
    await g.untilEnd();
    expect((await g.events()).find((e) => e.ev === 'scene_end')).toMatchObject({
      answer: 'ans_cake',
    });
    g.expectClean();
  });
});
