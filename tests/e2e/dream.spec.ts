import { expect } from '@playwright/test';
import { type LoggedEvent, test } from './game';

type W = { __ftr: { game: { scene: { isActive(k: string): boolean } } } };
const said = (ev: LoggedEvent[]) => ev.filter((e) => e.ev === 'line').map((e) => String(e.id));

/**
 * 1-5 공주의 꿈 (기획안 v0.18, design/story-ch01.md 8절): 더하기 카드로 다섯 명 깨우기 →
 * 꿈 구름에 스티커 4장 → 주문 → 잔치 → 결말 그림 + 챕터 도장
 */
test.describe('1-5 공주의 꿈', () => {
  test('카드 모자람·넘침 → 다섯 → 꿈 스티커(엉뚱 포함) → 주문 → 결말 그림·챕터 도장', async ({
    g,
    page,
  }) => {
    await g.open();
    await g.startPlace(5);
    await g.untilStep('wake');
    await g.waitCardsReady();
    // 모자람: 1 + 2 = 3 → 세 명이 깼다가 다시 잠들고 "조금 모자랐나 봐"
    await g.tapCardValue(1);
    await g.tapCardValue(2);
    await g.waitEvent("(e) => e.ev === 'line' && e.id === 'vo_ch01_s5_cards_less'");
    await g.waitCardsReady();
    // 넘침: 3 + 4 = 7 → 카드가 돌아오고 "자는 사람은 다섯 명뿐이야"
    await g.tapCardValue(3);
    await g.tapCardValue(4);
    await g.waitEvent("(e) => e.ev === 'line' && e.id === 'vo_ch01_s5_cards_more'");
    await g.waitCardsReady();
    // 맞음: 1 + 4 = 5
    await g.tapCardValue(1);
    await g.tapCardValue(4);
    await g.untilStep('dream');
    const cards = (await g.events()).filter((e) => e.ev === 'cards').map((e) => e.right);
    expect(cards).toEqual([false, false, true]);

    // 꿈 꾸미기: 꿈 스티커 3장 + 엉뚱 스티커 1장 (끌기 3번 + 콕-콕 1번)
    const zone = await g.objPos('dream');
    await g.dragPoints(await g.stickerPos('ch01_s5_stk_star'), { x: zone.x - 120, y: zone.y - 80 });
    await g.dragPoints(await g.stickerPos('ch01_s5_stk_cake_crown'), {
      x: zone.x + 120,
      y: zone.y - 80,
    });
    // 구름 밖에 놓으면 쟁반으로 돌아감 (세지 않음)
    await g.dragPoints(await g.stickerPos('ch01_s5_stk_bunny'), { x: 2100, y: 300 });
    await g.dragPoints(await g.stickerPos('ch01_s5_stk_bunny'), {
      x: zone.x - 120,
      y: zone.y + 80,
    });
    const flower = await g.stickerPos('ch01_s5_stk_flower');
    await g.tapAt(flower.x, flower.y);
    await page.waitForTimeout(250);
    await g.tapAt(zone.x + 120, zone.y + 80);
    await g.untilStep('chant');
    const ev = await g.events();
    expect(ev.filter((e) => e.ev === 'sticker').map((e) => [e.id, e.silly])).toEqual([
      ['ch01_s5_stk_star', false],
      ['ch01_s5_stk_cake_crown', true],
      ['ch01_s5_stk_bunny', false],
      ['ch01_s5_stk_flower', false],
    ]);
    // 엉뚱 스티커를 붙였으니 "이상하고 재밌는 꿈 꿨어!"
    expect(said(ev)).toContain('vo_ch01_s5_giggle');
    expect(said(ev)).toContain('vo_ch01_s5_princess_silly');
    expect(said(ev)).not.toContain('vo_ch01_s5_princess_thanks');

    // 주문: 한 번 누르고 나머지는 기다리면 저절로 (config spell.auto_sec)
    // — 누르는 간격에 기대지 않게 (느린 GitHub 컴퓨터에서는 두 번째 누르기 전에 저절로 켜질 수 있음)
    await expect.poll(() => g.step(), { timeout: 300_000 }).toBe('chant');
    await g.tapAt(1300, 700);
    await page.waitForFunction(
      () => (window as unknown as W).__ftr.game.scene.isActive('end'),
      null,
      {
        timeout: 300_000,
      },
    );
    const end = await g.events();
    // 덩어리 셋이 차례로 켜짐. 누른 것으로 켜진 게 있고, 마지막은(더 안 눌렀으니) 저절로.
    // 몇 번째가 눌려서 켜졌는지는 따지지 않는다 — 느린 컴퓨터에서는 앞 단계에서 넘기려고 누른
    // 손가락이 늦게 처리되어 첫 덩어리를 켤 수 있다
    const spells = end.filter((e) => e.ev === 'spell');
    expect(spells.map((e) => e.n)).toEqual([1, 2, 3]);
    expect(spells.some((e) => e.auto === false)).toBe(true);
    expect(spells.at(-1)?.auto).toBe(true);
    expect(said(end)).toEqual(
      expect.arrayContaining(['vo_ch01_s5_castle_wake', 'vo_ch01_s5_witch_come', 'vo_ch01_s5_end']),
    );
    expect(end.find((e) => e.ev === 'chapter_done')).toMatchObject({
      chapter: 'ch01',
      first: true,
    });
    // 결말 그림 + 챕터 도장이 저장됨 (붙인 스티커와 자리)
    const ch = await page.evaluate(
      () =>
        (
          window as unknown as {
            __ftr: {
              progress(): { chapters: Record<string, { done: boolean; dream: unknown[] }> };
            };
          }
        ).__ftr.progress().chapters.ch01,
    );
    expect(ch?.done).toBe(true);
    expect(ch?.dream).toHaveLength(4);
    g.expectClean();
  });

  test('다시 하면 목표 4 (경비병 하나는 없음), 여는 말·스티커 시범은 처음 한 번만', async ({
    g,
    page,
  }) => {
    await g.open();
    await g.seedSave({
      save_version: 5,
      settings: { dev_label_mode: 'scene', dev_fps: false },
      progress: {
        scenes: { ch01_s5_dream: { cleared: true, found: [] } },
        map_here: { ch01: 5 },
        missions: { 'ch01_s5_dream/wake': 0 },
        seen: ['ch01_s0_prologue', 'map:ch01', 'demo:sticker'],
        chapters: { ch01: { done: true, dream: [] } },
      },
    });
    await page.reload();
    await g.startPlace(5);
    await g.untilStep('wake');
    const hidden = await page.evaluate(
      () =>
        (
          window as unknown as {
            __ftr: {
              game: {
                scene: {
                  getScene(k: string): {
                    view: { objects: Map<string, { holder: { visible: boolean } }> };
                  };
                };
              };
            };
          }
        ).__ftr.game.scene
          .getScene('scene')
          .view.objects.get('guard_3')?.holder.visible,
    );
    expect(hidden).toBe(false);
    await g.tapCardValue(1);
    await g.tapCardValue(3);
    await g.untilStep('dream');
    const ev = await g.events();
    expect(said(ev)).toContain('vo_ch01_s5_cards_4');
    expect(said(ev)).not.toContain('vo_ch01_s5_intro');
    expect(ev.filter((e) => e.ev === 'demo')).toEqual([]);
    expect(ev.find((e) => e.ev === 'cards')).toMatchObject({ picked: [1, 3], right: true });
    g.expectClean();
  });
});
