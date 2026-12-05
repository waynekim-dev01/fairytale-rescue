import type Phaser from 'phaser';
import type { z } from 'zod';
import { config } from '../app/config';
import { voice } from '../app/voice';
import { playSfx } from '../audio/sfx';
import type { Priority } from '../audio/voice-queue';
import { fitScale } from '../logic/layout';
import { burst } from '../motion/particles';
import { playOnce, rebase } from '../motion/presets';
import { cutTweens, tweenAsync } from '../motion/tween';
import type { Layers } from '../scene/layers';
import type { SceneView } from '../scene/scene-view';
import type { StillAlive } from '../scene/still-alive';
import { theme } from '../ui/theme';
import { ensureTexture } from '../ui/widgets';
import type { Cue, MoveTo } from './catalog';

/**
 * 연출 큐 실행기 (설계안 6-2절). 장면 JSON의 연출 목록을 차례로 실행한다.
 * - 큐는 앞의 것이 끝나야 다음이 시작된다. 단 "line"(대사)은 말을 시작하고 바로 다음 큐로 (말하면서 움직임).
 *   한 연출 안에 대사가 여럿이면 앞 대사가 끝난 뒤에 다음 대사 (v0.18)
 * - 연출은 마지막 큐와 마지막 대사가 모두 끝나야 끝난다.
 * - 물체 칸의 "$target"은 지금 누른 대상이다 (공통 반응용).
 */
export interface CueContext {
  scene: Phaser.Scene;
  view: SceneView;
  layers: Layers;
  still: StillAlive;
  target?: string;
  /** 지금 쓴 도구 ("$tool", v0.15) */
  tool?: string;
  linePriority: Priority;
  /** 그린 선 모양 바꾸기 (그리기 조작이 받아 처리) */
  styleDrawing?: (style: string) => void;
  giveTool?: (id: string) => void;
  takeTool?: (id: string) => void;
}

function delay(scene: Phaser.Scene, ms: number): Promise<void> {
  return new Promise((resolve) => {
    scene.time.delayedCall(ms, () => resolve());
  });
}

/**
 * 구조대원이 대상 옆으로 걸어간다 (대상 왼쪽).
 * 발은 대상 바닥 높이인데, 높이 있는 대상(용의 입·마녀 머리)이면 땅(처음 서 있던 높이)에 선다 — 공중에 뜨지 않게.
 */
function walkTo(ctx: CueContext, objId: string): Promise<void> {
  const { view, scene } = ctx;
  const c = view.centerOf(objId);
  const o = view.objects.get(objId)?.data;
  if (!c || !o) return Promise.resolve();
  const halfW = o.role === 'draw_target' ? 0 : o.w / 2;
  const bottom = o.role === 'draw_target' ? c.y + 200 : c.y + o.h / 2;
  const stageBottom = config.screen.design_height * (1 - config.screen.subtitle_band);
  const x = Math.max(config.actors.hero_w / 2, c.x - halfW - config.actors.hero_w * 0.4);
  const y = Math.min(stageBottom, Math.max(view.heroGround, bottom));
  const dist = Math.hypot(view.hero.x - x, view.hero.y - y);
  const ms = Math.max(200, (dist / config.anim.hero_walk_px_per_sec) * 1000);
  return new Promise((resolve) => {
    scene.tweens.add({
      targets: view.hero,
      x,
      y,
      duration: ms,
      ease: 'Sine.easeInOut',
      onComplete: () => resolve(),
    });
  });
}

/**
 * 그리기 시범 (그림 3차): 가리키는 손(ui_hand_point, 손가락 끝 = 선 끝)이 path를 따라 붓 선을 긋고,
 * 다 그으면 선과 손이 사라진다. 시간·크기는 config ui.hand_*.
 */
async function handDraw(ctx: CueContext, path: readonly { x: number; y: number }[]): Promise<void> {
  const { scene, layers } = ctx;
  const ui = config.ui;
  const first = path[0];
  if (!first) return;
  const line = scene.add.graphics().setDepth(940);
  const hand = scene.add
    .image(first.x, first.y, ensureTexture(scene, 'ui_hand_point'))
    .setOrigin(0.93, 0.1) // 손가락 끝
    .setDisplaySize(ui.hand_px, ui.hand_px * (393 / 400))
    .setDepth(941)
    .setAlpha(0);
  layers.ui.add([line, hand]);
  await tweenAsync(scene, { targets: hand, alpha: 1, duration: 200 });
  // 구간 길이에 비례해 나눠 그린다
  const segs = path.slice(1).map((p, i) => {
    const a = path[i] ?? first;
    return { a, b: p, len: Math.hypot(p.x - a.x, p.y - a.y) };
  });
  const total = segs.reduce((s, g) => s + g.len, 0) || 1;
  const drawn: { x: number; y: number }[] = [first];
  const width = config.draw_connect.line_width_px;
  const redraw = () => {
    line.clear().lineStyle(width, theme.brush, 0.9);
    line.beginPath();
    drawn.forEach((p, i) => {
      if (i === 0) line.moveTo(p.x, p.y);
      else line.lineTo(p.x, p.y);
    });
    line.strokePath();
  };
  for (const g of segs) {
    if (!scene.scene.isActive()) break;
    const t = { k: 0 };
    drawn.push({ ...g.a });
    await tweenAsync(scene, {
      targets: t,
      k: 1,
      duration: (ui.hand_draw_sec * 1000 * g.len) / total,
      ease: 'Linear',
      onUpdate: () => {
        const x = g.a.x + (g.b.x - g.a.x) * t.k;
        const y = g.a.y + (g.b.y - g.a.y) * t.k;
        drawn[drawn.length - 1] = { x, y };
        hand.setPosition(x, y);
        redraw();
      },
    });
  }
  await tweenAsync(scene, {
    targets: [line, hand],
    alpha: 0,
    duration: ui.hand_fade_sec * 1000,
  });
  line.destroy();
  hand.destroy();
}

/**
 * 쓴 도구가 대상 자리에 나타나 프리셋대로 움직이고(통 튕김·흐물흐물) 가방 칸으로 톡 날아 돌아간다 (v0.15).
 * 도구는 가방에 그대로 있다 — 그림만 다녀온다.
 */
async function toolVisit(
  ctx: CueContext,
  toolId: string,
  at: string,
  preset: string | undefined,
  burstKind: Parameters<typeof burst>[2] | undefined,
  other?: string,
): Promise<void> {
  const { scene, view, layers } = ctx;
  const tool = view.data.tools.find((t) => t.id === toolId);
  const c = view.centerOf(at);
  if (!tool || !c) return;
  // 다른 그림이 다녀오면(털뭉치 빗자루, v0.18) 한 변이 아이콘 크기의 1.5배인 상자에 맞춤
  const size = config.bag.icon_px * (other ? 1.5 : 1);
  const img = scene.add.image(c.x, c.y, ensureTexture(scene, other ?? tool.icon, 256, 256));
  img.setScale(fitScale(img.width, img.height, size, size)).setDepth(950);
  layers.ui.add(img);
  await playOnce(scene, img, 'pop', {}, true);
  if (burstKind) burst(scene, layers.stage, burstKind, c.x, c.y, 'few');
  if (preset) await playOnce(scene, img, preset);
  const home = view.slotOf(toolId) ?? { x: view.pot.x, y: view.pot.y };
  await tweenAsync(scene, {
    targets: img,
    x: home.x,
    y: home.y,
    scale: img.scale * 0.6,
    duration: config.anim.tool_visit_fly_sec * 1000,
    ease: 'Quad.easeIn',
  });
  img.destroy();
}

type Movable = Phaser.GameObjects.Container;

/**
 * 옮길 것 (v0.18 move): "$hero"면 주인공(발 기준), 물체면 그 받침.
 * at()은 지금 자리(주인공은 발, 물체는 가운데), put(x, y)는 그 자리가 (x, y)가 되게 받침 자리를 돌려줌
 */
function mover(
  ctx: CueContext,
  ref: string,
):
  | {
      holder: Movable;
      at(): { x: number; y: number };
      put(p: { x: number; y: number }): { x: number; y: number };
      id?: string;
    }
  | undefined {
  const { view } = ctx;
  if (ref === '$hero')
    return {
      holder: view.hero,
      at: () => ({ x: view.hero.x, y: view.hero.y }),
      put: (p) => p,
    };
  const id = ref === '$target' ? ctx.target : ref;
  const v = id ? view.objects.get(id) : undefined;
  if (!id || !v?.holder) return undefined;
  const holder = v.holder;
  return {
    holder,
    id,
    at: () => view.centerOf(id) ?? { x: holder.x, y: holder.y },
    put: (p) => {
      const c = view.centerOf(id) ?? { x: holder.x, y: holder.y };
      return { x: holder.x + (p.x - c.x), y: holder.y + (p.y - c.y) };
    },
  };
}

/** 옮길 곳 → 옮길 것의 기준점(주인공은 발, 물체는 가운데) 자리 */
function destination(
  ctx: CueContext,
  who: string,
  to: z.infer<typeof MoveTo>,
): { x: number; y: number } | undefined {
  const { view } = ctx;
  const isHero = who === '$hero';
  if (typeof to === 'object') return to;
  if (to === '$home') {
    if (isHero) return { x: view.data.actors.hero.x, y: view.heroGround };
    const id = who === '$target' ? ctx.target : who;
    const o = id ? view.objects.get(id)?.data : undefined;
    return o && o.role !== 'draw_target' ? { x: o.x, y: o.y } : undefined;
  }
  if (to === '$hero') {
    if (isHero) return undefined;
    // 주인공 머리 위 (작아진 주인공이면 작아진 머리 위)
    const top = view.hero.y - config.actors.hero_h * view.hero.scaleY;
    return { x: view.hero.x, y: top - 40 };
  }
  const id = to === '$target' ? ctx.target : to;
  if (!id) return undefined;
  const c = view.centerOf(id);
  const o = view.objects.get(id)?.data;
  if (!c || !o) return undefined;
  // 주인공은 그 물체 앞 바닥(아래 가운데)에 선다
  if (isHero) return { x: c.x, y: o.role === 'draw_target' ? c.y : c.y + o.h / 2 };
  return c;
}

/** 연출 move (v0.18): 물체·주인공을 옮긴다. with는 같은 만큼 같이 옮겨짐 */
async function moveCue(
  ctx: CueContext,
  who: string,
  to: z.infer<typeof MoveTo>,
  withRef: string | undefined,
): Promise<void> {
  const { scene, view } = ctx;
  const m = mover(ctx, who);
  const dest = destination(ctx, who, to);
  if (!m || !dest) return;
  const from = m.at();
  const dx = dest.x - from.x;
  const dy = dest.y - from.y;
  const ms = Math.max(200, (Math.hypot(dx, dy) / config.anim.move_px_per_sec) * 1000);
  const rider = withRef ? mover(ctx, withRef) : undefined;
  const go = (mv: NonNullable<typeof m>, target: { x: number; y: number }) =>
    tweenAsync(scene, {
      targets: mv.holder,
      x: target.x,
      y: target.y,
      duration: ms,
      ease: 'Sine.easeInOut',
      onUpdate: () => {
        if (mv.id) view.followLabel(mv.id);
      },
    }).then(() => {
      rebase(mv.holder, { x: mv.holder.x, y: mv.holder.y });
      if (mv.id) view.followLabel(mv.id);
    });
  const target = m.put(dest);
  // 옮기는 물체는 앞으로 (가려지지 않게) + 누를 수 없게, 처음 자리로 돌아오면 원래대로
  for (const mv of [m, rider])
    if (mv?.id) {
      view.bringFront(mv.id, true);
      view.setTouchable(mv.id, false);
    }
  const jobs = [go(m, target)];
  if (rider) jobs.push(go(rider, { x: rider.holder.x + dx, y: rider.holder.y + dy }));
  await Promise.all(jobs);
  if (to === '$home')
    for (const mv of [m, rider])
      if (mv?.id) {
        view.bringFront(mv.id, false);
        view.setTouchable(mv.id, true);
      }
}

/** 연출 hero_scale (v0.18): 주인공 크기 바꾸기 (발 기준). 숨쉬기 중이면 숨쉬기는 멈춘다 */
async function heroScale(ctx: CueContext, scale: number): Promise<void> {
  const { scene, view } = ctx;
  cutTweens(scene, view.hero);
  await tweenAsync(scene, {
    targets: view.hero,
    scale,
    duration: config.anim.hero_scale_sec * 1000,
    ease: 'Back.easeOut',
  });
  rebase(view.hero, { sx: scale, sy: scale });
}

/**
 * 기울이기 시범 (v0.18 1-3): 태블릿 모양 판을 쥔 손이 나타나 좌우로 두 번 갸웃하고 사라진다.
 * 시간·각도는 config ui.hand_tilt_*
 */
async function handTilt(ctx: CueContext, at: { x: number; y: number }): Promise<void> {
  const { scene, layers } = ctx;
  const ui = config.ui;
  const w = ui.hand_px * 1.6;
  const h = w * 0.62;
  const pad = tabletPad(scene, w, h);
  const hand = scene.add
    .image(w * 0.42, h * 0.1, ensureTexture(scene, 'ui_hand_point'))
    .setOrigin(0.93, 0.1)
    .setDisplaySize(ui.hand_px, ui.hand_px * (393 / 400));
  const box = scene.add.container(at.x, at.y, [pad, hand]).setDepth(941).setAlpha(0);
  layers.ui.add(box);
  await tweenAsync(scene, { targets: box, alpha: 1, duration: 200 });
  const quarter = (ui.hand_tilt_sec * 1000) / 8;
  for (const deg of [ui.hand_tilt_deg, -ui.hand_tilt_deg, ui.hand_tilt_deg, -ui.hand_tilt_deg]) {
    if (!scene.scene.isActive()) break;
    await tweenAsync(scene, {
      targets: box,
      angle: deg,
      duration: quarter,
      ease: 'Sine.easeInOut',
      yoyo: true,
    });
  }
  await tweenAsync(scene, { targets: box, alpha: 0, duration: ui.hand_fade_sec * 1000 });
  box.destroy();
}

/** 태블릿 모양 판 (둥근 네모 + 화면) */
function tabletPad(scene: Phaser.Scene, w: number, h: number): Phaser.GameObjects.Graphics {
  const gr = scene.add.graphics();
  gr.fillStyle(0x4a4640, 1).fillRoundedRect(-w / 2, -h / 2, w, h, 24);
  gr.fillStyle(0xfff3c4, 1).fillRoundedRect(-w / 2 + 16, -h / 2 + 16, w - 32, h - 32, 12);
  return gr;
}

export async function runCues(cues: readonly Cue[], ctx: CueContext): Promise<void> {
  const { scene, view } = ctx;
  const speech: Promise<unknown>[] = [];
  let lastLine: Promise<unknown> = Promise.resolve();
  const objOf = (ref: string | undefined) => (ref === '$target' ? ctx.target : ref);
  const toolOf = (ref: string) => (ref === '$tool' ? ctx.tool : ref);
  for (const cue of cues) {
    if (!scene.scene.isActive()) break;
    switch (cue.do) {
      case 'line': {
        // 한 연출 안의 대사는 차례로 (같은 순위끼리 끊지 않게 — v0.18 1-1 재채기 → 열렸어 → 잠꼬대)
        const id = cue.id;
        lastLine = lastLine.then(() =>
          scene.scene.isActive() ? voice.say(id, ctx.linePriority) : undefined,
        );
        speech.push(lastLine);
        break;
      }
      case 'move_hero': {
        const id = objOf(cue.to);
        if (id) await walkTo(ctx, id);
        break;
      }
      case 'motion': {
        const sprite =
          cue.obj === '$hero' ? view.heroSprite : view.objects.get(objOf(cue.obj) ?? '')?.sprite;
        if (sprite) await playOnce(scene, sprite, cue.preset, cue);
        break;
      }
      case 'swap': {
        const id = objOf(cue.obj);
        if (id) view.swapImage(id, cue.img);
        break;
      }
      case 'show': {
        const id = objOf(cue.obj);
        if (!id) break;
        view.setObjectVisible(id, true);
        const sprite = view.objects.get(id)?.sprite;
        if (sprite && cue.preset) await playOnce(scene, sprite, cue.preset, {}, true);
        break;
      }
      case 'hide': {
        const id = objOf(cue.obj);
        if (id) view.setObjectVisible(id, false);
        break;
      }
      case 'particles': {
        const id = objOf(cue.at);
        const c = id ? view.centerOf(id) : { x: view.pot.x, y: view.pot.y };
        if (c) burst(scene, ctx.layers.stage, cue.kind, c.x, c.y, cue.amount);
        break;
      }
      case 'sfx':
        playSfx(cue.id);
        break;
      case 'wait':
        await delay(scene, config.anim.wait_sec[cue.len] * 1000);
        break;
      case 'shake': {
        const { shake_max_px, shake_max_sec } = config.safety;
        scene.cameras.main.shake(shake_max_sec * 1000, shake_max_px / config.screen.design_width);
        break;
      }
      case 'revive': {
        const id = objOf(cue.obj);
        if (id) await ctx.still.reviveObject(id);
        else
          await ctx.still.reviveAll(
            ctx.target ? (view.centerOf(ctx.target) ?? { x: 0, y: 0 }) : { x: 0, y: 0 },
          );
        break;
      }
      case 'style_drawing':
        ctx.styleDrawing?.(cue.style);
        break;
      case 'give_tool':
        ctx.giveTool?.(cue.tool);
        break;
      case 'take_tool':
        ctx.takeTool?.(cue.tool);
        break;
      case 'hand_draw':
        await handDraw(ctx, cue.path);
        break;
      case 'set_tap':
        view.setTapAnim(cue.obj, cue.anim);
        break;
      case 'move':
        await moveCue(ctx, cue.obj, cue.to, cue.with);
        break;
      case 'stop':
        await view.stopRestless(cue.obj, config.anim.stop_sec);
        break;
      case 'hand_tilt':
        await handTilt(ctx, cue.at);
        break;
      case 'hero_scale':
        await heroScale(ctx, cue.scale);
        break;
      case 'tool_visit': {
        const t = toolOf(cue.tool);
        const at = objOf(cue.at);
        if (t && at) await toolVisit(ctx, t, at, cue.preset, cue.burst, cue.img);
        break;
      }
    }
  }
  await Promise.all(speech);
}
