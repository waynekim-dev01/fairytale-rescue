import { expect } from '@playwright/test';
import { type LoggedEvent, test } from './game';

const said = (ev: LoggedEvent[]) => ev.filter((e) => e.ev === 'line').map((e) => String(e.id));

/**
 * 1-1 성문 앞 (기획안 v0.18, design/story-ch01.md 9절): 정답 3개(낚싯대로 열쇠 빌리기·도르래 바구니·
 * 작아지는 물약으로 고양이 문) + 숨은 정답(깃발 뒤 깃털 → 문지기 재채기) + 엉뚱한 답 6개 + 모양 고르기 미션
 */
test.describe('1-1 성문 앞', () => {
  test('맨손·단서 → 엉뚱 3개 → 낚싯대로 열쇠 빌리기(끌어다 놓기) → 모양 미션 맞힘 → 끝', async ({
    g,
  }) => {
    await g.open();
    await g.startPlace(1);
    await g.untilStep('solve');

    // 맨손: 열쇠는 너무 높고, 바구니 줄은 짧고, 문지기는 첫 번째 꾸벅꾸벅 → 두 번째 코가 간질간질
    await g.use(null, 'keyring');
    await g.use(null, 'basket');
    await g.use(null, 'guard');
    await g.use(null, 'guard');
    // 고양이 문을 만지면 고양이가 쏙 들어갔다 나옴 (단서), 고양이를 눌러도
    await g.use(null, 'catdoor');
    await g.tapObj('cat');
    await g.idle();
    // 엉뚱한 답
    await g.use('trumpet', 'guard');
    await g.use('potion', 'guard');
    await g.use('fishing_rod', 'gate');
    // 정답: 낚싯대를 열쇠 꾸러미로 끌어다 놓기
    await g.dragTool('fishing_rod', await g.objPos('keyring'));
    await g.idle();
    expect(await g.attempts()).toEqual([
      { result: 'bare_hand', answer: undefined },
      { result: 'bare_hand', answer: undefined },
      { result: 'bare_hand', answer: undefined },
      { result: 'bare_hand', answer: undefined },
      { result: 'bare_hand', answer: undefined },
      { result: 'silly', answer: 'sil_trumpet_guard' },
      { result: 'silly', answer: 'sil_potion_guard' },
      { result: 'silly', answer: 'sil_rod_gate' },
      { result: 'correct', answer: 'ans_key' },
    ]);
    const lines = said(await g.events());
    for (const id of [
      'vo_ch01_s1_bare_keys',
      'vo_ch01_s1_bare_basket',
      'vo_ch01_s1_bare_guard',
      'vo_ch01_s1_bare_guard_2',
      'vo_ch01_s1_bare_cat',
      'vo_ch01_s1_answer_key',
    ])
      expect(lines).toContain(id);
    expect((await g.events()).some((e) => e.ev === 'clue' && e.id === 'cat')).toBe(true);

    // 모양 고르기 미션: 묻는 모양의 열쇠를 고름
    await g.waitMission();
    const asked = await g.missionChoice();
    await g.tapChoice(asked);
    await g.untilEnd();
    const ev = await g.events();
    expect(ev.find((e) => e.ev === 'mission')).toMatchObject({ picked: asked, right: true });
    expect(said(ev)).toContain(`vo_ch01_s1_mission_right_${asked}`);
    expect(ev.find((e) => e.ev === 'scene_end')).toMatchObject({ answer: 'ans_key' });
    g.expectClean();
  });

  test('깃발에서 깃털 줍기 → 엉뚱 3개(성문) → 재채기(숨은 정답) → 미션 틀리면 부기가 가리킴', async ({
    g,
  }) => {
    await g.open();
    await g.startPlace(1);
    await g.untilStep('solve');
    // 조는 깃발을 누르면 깃털이 팔랑 → 가방에
    await g.tapObj('flag');
    await g.idle();
    await g.use('rope', 'gate');
    await g.use('tickle_feather', 'gate');
    await g.use('trumpet', 'gate');
    await g.use('tickle_feather', 'guard');
    expect(await g.attempts()).toEqual([
      { result: 'silly', answer: 'sil_rope_gate' },
      { result: 'silly', answer: 'sil_feather_gate' },
      { result: 'silly', answer: 'sil_trumpet_gate' },
      { result: 'hidden', answer: 'ans_sneeze' },
    ]);
    const ev = await g.events();
    expect(ev.find((e) => e.ev === 'pickup')).toMatchObject({
      tool: 'tickle_feather',
      spot: 'flag',
    });
    // 재채기 → 열렸어 → 잠꼬대가 차례로 (한 연출 안의 대사는 끊지 않음)
    const order = said(ev).filter((id) =>
      ['vo_ch01_s1_sneeze', 'vo_ch01_s1_hidden', 'vo_ch01_s1_sleeptalk'].includes(id),
    );
    expect(order).toEqual(['vo_ch01_s1_sneeze', 'vo_ch01_s1_hidden', 'vo_ch01_s1_sleeptalk']);

    // 미션: 틀린 열쇠를 고르면 흔들리기만, 부기가 맞는 열쇠를 가리키며 정답 대사 → 진행
    await g.waitMission();
    const asked = await g.missionChoice();
    const wrong = ['star', 'heart', 'circle'].find((c) => c !== asked) ?? 'star';
    await g.tapChoice(wrong);
    await g.untilEnd();
    const after = await g.events();
    const picks = after.filter((e) => e.ev === 'mission');
    expect(picks[0]).toMatchObject({ picked: wrong, right: false });
    expect(picks[1]).toMatchObject({ picked: asked, right: true, helped: true });
    expect(said(after)).toContain(`vo_ch01_s1_mission_right_${asked}`);
    expect(after.find((e) => e.ev === 'scene_end')).toMatchObject({ answer: 'ans_sneeze' });
    g.expectClean();
  });

  test('밧줄로 도르래 바구니 타기(정답)', async ({ g }) => {
    await g.open();
    await g.startPlace(1);
    await g.untilStep('solve');
    await g.use('rope', 'basket');
    expect(await g.attempts()).toEqual([{ result: 'correct', answer: 'ans_basket' }]);
    await g.waitMission();
    await g.tapChoice(await g.missionChoice());
    await g.untilEnd();
    expect((await g.events()).find((e) => e.ev === 'scene_end')).toMatchObject({
      answer: 'ans_basket',
    });
    g.expectClean();
  });

  test('작아지는 물약으로 고양이 문(정답, 끌어다 놓기) + 가만히 있으면 고양이 단서', async ({
    g,
  }) => {
    await g.open();
    await g.startPlace(1);
    await g.untilStep('solve');
    // 가만히 단서는 답 경로 시험에서 꺼 두므로(noTimedDemos) 다시 켜고 기다린다 (12초마다)
    await g.page.evaluate(() => {
      const s = (
        window as unknown as {
          __ftr: { game: { scene: { getScene(k: string): { play: { timedDemos: boolean } } } } };
        }
      ).__ftr.game.scene.getScene('scene');
      s.play.timedDemos = true;
    });
    await g.waitEvent("(e) => e.ev === 'idle_clue' && e.anim === 'c_cat_peek'");
    await g.page.evaluate(() => {
      const s = (
        window as unknown as {
          __ftr: { game: { scene: { getScene(k: string): { play: { timedDemos: boolean } } } } };
        }
      ).__ftr.game.scene.getScene('scene');
      s.play.timedDemos = false;
    });
    await g.dragTool('potion', await g.objPos('catdoor'));
    await g.idle();
    expect((await g.attempts()).at(-1)).toEqual({ result: 'correct', answer: 'ans_cat' });
    await g.waitMission();
    await g.tapChoice(await g.missionChoice());
    await g.untilEnd();
    expect((await g.events()).find((e) => e.ev === 'scene_end')).toMatchObject({
      answer: 'ans_cat',
    });
    g.expectClean();
  });
});
