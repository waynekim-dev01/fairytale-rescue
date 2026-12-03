import type Phaser from 'phaser';
import { config } from '../app/config';
import { voice } from '../app/voice';
import { playSfx } from '../audio/sfx';
import type { Priority } from '../audio/voice-queue';
import { burst } from '../motion/particles';
import { playOnce } from '../motion/presets';
import type { Layers } from '../scene/layers';
import type { SceneView } from '../scene/scene-view';
import type { StillAlive } from '../scene/still-alive';
import type { Cue } from './catalog';

/**
 * 연출 큐 실행기 (설계안 6-2절). 장면 JSON의 연출 목록을 차례로 실행한다.
 * - 큐는 앞의 것이 끝나야 다음이 시작된다. 단 "line"(대사)은 말을 시작하고 바로 다음 큐로 (말하면서 움직임).
 * - 연출은 마지막 큐와 마지막 대사가 모두 끝나야 끝난다.
 * - 물체 칸의 "$target"은 지금 누른 대상이다 (공통 반응용).
 */
export interface CueContext {
  scene: Phaser.Scene;
  view: SceneView;
  layers: Layers;
  still: StillAlive;
  target?: string;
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

export async function runCues(cues: readonly Cue[], ctx: CueContext): Promise<void> {
  const { scene, view } = ctx;
  const speech: Promise<unknown>[] = [];
  const objOf = (ref: string | undefined) => (ref === '$target' ? ctx.target : ref);
  for (const cue of cues) {
    if (!scene.scene.isActive()) break;
    switch (cue.do) {
      case 'line':
        speech.push(voice.say(cue.id, ctx.linePriority));
        break;
      case 'move_hero': {
        const id = objOf(cue.to);
        if (id) await walkTo(ctx, id);
        break;
      }
      case 'motion': {
        const sprite = view.objects.get(objOf(cue.obj) ?? '')?.sprite;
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
    }
  }
  await Promise.all(speech);
}
