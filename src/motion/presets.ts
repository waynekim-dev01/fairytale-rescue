import type Phaser from 'phaser';
import { config } from '../app/config';
import { presetParams } from './params';
import { cutTweens, takeTurn, tweenAsync } from './tween';

/**
 * 움직임 프리셋 5종 (설계안 9절): 말랑·둥실·숨쉬기·흔들·팝.
 * - 한 번 움직이기(playOnce): 그림(sprite)의 크기·각도·위치를 잠깐 바꿨다 제자리로.
 * - 계속 움직이기(startLoop): 그림을 감싼 받침(holder)을 움직인다.
 *   둘이 다른 것을 움직여서, 숨쉬는 중에 눌러도 말랑 반응이 겹쳐 나온다.
 * 물체 그림은 아래 가운데가 기준점이라, 말랑·흔들이 바닥을 딛고 움직인다.
 */
type Movable = Phaser.GameObjects.Components.Transform & Phaser.GameObjects.GameObject;

function base(target: Movable): { sx: number; sy: number; x: number; y: number; angle: number } {
  const t = target as Movable & {
    getData(k: string): unknown;
    setData(k: string, v: unknown): void;
  };
  let b = t.getData('motionBase') as ReturnType<typeof base> | undefined;
  if (!b) {
    b = { sx: target.scaleX, sy: target.scaleY, x: target.x, y: target.y, angle: target.angle };
    t.setData('motionBase', b);
  }
  return b;
}

/**
 * 그림의 축을 가운데로 (v0.18 spin·굴러가는 실뭉치). 물체 그림은 아래 가운데가 기준점이라
 * 그대로 돌리면 바닥을 축으로 휘둘린다. 같은 자리에 보이도록 위치도 반 높이만큼 올린다. 한 번만 바꿈
 */
export function centerPivot(img: Movable & Phaser.GameObjects.Components.Origin): void {
  const t = img as typeof img & {
    getData(k: string): unknown;
    setData(k: string, v: unknown): void;
    displayHeight: number;
  };
  if (t.getData('centerPivot') === true) return;
  t.setData('centerPivot', true);
  const dy = (t.originY - 0.5) * t.displayHeight;
  img.setOrigin(0.5, 0.5);
  img.setY(img.y - dy);
  const b = t.getData('motionBase') as ReturnType<typeof base> | undefined;
  if (b) t.setData('motionBase', { ...b, y: b.y - dy });
}

/** 기다릴 수 있는 움직임 (끊겨도 약속을 지킴 — motion/tween.ts) */
function tween(
  scene: Phaser.Scene,
  cfg: Phaser.Types.Tweens.TweenBuilderConfig & { targets: Movable },
): Promise<void> {
  return tweenAsync(scene, cfg);
}

/** 한 번 움직이기. 끝나면 resolve. appear=true면 "팝"이 0에서 커지며 나타난다. */
export async function playOnce(
  scene: Phaser.Scene,
  target: Movable,
  name: string,
  spec: Record<string, unknown> = {},
  appear = false,
): Promise<void> {
  const p = presetParams(config, name, spec);
  const b = base(target);
  // 같은 그림을 다시 움직이면 앞 움직임은 여기서 끝난 것으로 (앞 연출이 갇히지 않게)
  cutTweens(scene, target);
  const stillMine = takeTurn(target);
  target.setScale(b.sx, b.sy).setAngle(b.angle).setPosition(b.x, b.y);
  switch (name) {
    case 'squash': {
      const a = p.amount ?? 0.15;
      await tween(scene, {
        targets: target,
        scaleX: b.sx * (1 + a),
        scaleY: b.sy * (1 - a),
        duration: ((p.dur_sec ?? 0.25) * 1000) / 2,
        ease: 'Quad.easeOut',
        yoyo: true,
      });
      break;
    }
    case 'pop': {
      const o = p.overshoot ?? 1.2;
      const ms = (p.dur_sec ?? 0.3) * 1000;
      if (appear) {
        target.setScale(0);
        await tween(scene, {
          targets: target,
          scaleX: b.sx,
          scaleY: b.sy,
          duration: ms,
          ease: `Back.easeOut`,
        });
      } else {
        await tween(scene, {
          targets: target,
          scaleX: b.sx * o,
          scaleY: b.sy * o,
          duration: ms / 2,
          ease: 'Quad.easeOut',
          yoyo: true,
        });
      }
      break;
    }
    case 'bob': {
      await tween(scene, {
        targets: target,
        y: b.y - (p.amp_px ?? 12),
        duration: ((p.period_sec ?? 2.4) * 1000) / 2,
        ease: 'Sine.easeInOut',
        yoyo: true,
      });
      break;
    }
    case 'breathe': {
      const s = p.scale ?? 0.02;
      await tween(scene, {
        targets: target,
        scaleX: b.sx * (1 + s),
        scaleY: b.sy * (1 + s),
        duration: ((p.period_sec ?? 3.2) * 1000) / 2,
        ease: 'Sine.easeInOut',
        yoyo: true,
      });
      break;
    }
    case 'sway': {
      const deg = p.deg ?? 3;
      const quarter = ((p.period_sec ?? 2.8) * 1000) / 4;
      await tween(scene, {
        targets: target,
        angle: b.angle + deg,
        duration: quarter,
        ease: 'Sine.easeOut',
        yoyo: true,
      });
      if (!stillMine()) return;
      await tween(scene, {
        targets: target,
        angle: b.angle - deg,
        duration: quarter,
        ease: 'Sine.easeOut',
        yoyo: true,
      });
      break;
    }
    case 'grow': {
      // 쑥 커지는 동안만 기다리고, 잠시 뒤 돌아오기는 뒤에서 (그동안 아이가 계속 할 수 있게 — v0.15)
      const k = p.scale ?? 1.2;
      const ms = (p.dur_sec ?? 0.5) * 1000;
      await tween(scene, {
        targets: target,
        scaleX: b.sx * k,
        scaleY: b.sy * k,
        duration: ms,
        ease: 'Back.easeOut',
      });
      if (!stillMine()) return;
      scene.tweens.add({
        targets: target,
        scaleX: b.sx,
        scaleY: b.sy,
        delay: (p.hold_sec ?? 3) * 1000,
        duration: ms,
        ease: 'Sine.easeInOut',
      });
      // 돌아오기가 끝날 때까지 이 움직임이 그림을 맡는다 (제자리로 바로 돌리지 않음)
      return;
    }
    case 'hop': {
      // 깡충: 위로 뛰었다 내려옴 (v0.18)
      await tween(scene, {
        targets: target,
        y: b.y - (p.height_px ?? 60),
        duration: ((p.dur_sec ?? 0.45) * 1000) / 2,
        ease: 'Quad.easeOut',
        yoyo: true,
      });
      break;
    }
    case 'spin': {
      // 빙글: 그림 가운데를 축으로 turns바퀴 (v0.18) — 그림(sprite)에만. 밝기는 안 바뀜
      const img = target as Movable & Phaser.GameObjects.Components.Origin;
      if ('setOrigin' in img) centerPivot(img);
      const nb = base(target);
      const turns = p.turns ?? 1;
      await tween(scene, {
        targets: target,
        angle: nb.angle + 360 * turns,
        duration: (p.period_sec ?? 1.2) * 1000 * turns,
        ease: 'Sine.easeInOut',
      });
      if (stillMine()) target.setAngle(nb.angle);
      return;
    }
    case 'wiggle': {
      // 좌우로 잘게 떨다가 잦아듦 (밝기는 안 바뀜 — 번쩍임 규칙과 상관없음). 1초에 8번 오감
      const amp = p.amp_px ?? 8;
      const sec = p.dur_sec ?? 1;
      const t = { k: 0 };
      await tweenAsync(scene, {
        targets: t,
        k: 1,
        duration: sec * 1000,
        ease: 'Linear',
        onUpdate: () => {
          // 그새 다른 움직임이 이 그림을 맡았으면 손대지 않는다
          if (stillMine())
            target.setX(b.x + amp * Math.sin(t.k * sec * 8 * Math.PI * 2) * (1 - t.k));
        },
      });
      break;
    }
    default:
      break;
  }
  // 그새 다른 움직임이 시작됐으면 제자리로 돌리지 않는다 (그 움직임이 이어서 맡음)
  if (stillMine()) target.setScale(b.sx, b.sy).setAngle(b.angle).setPosition(b.x, b.y);
}

/**
 * 옮기거나 크기를 바꾼 뒤 (v0.18 move·hero_scale): 움직임 기준을 새 값으로 —
 * 멈춤·살아남이 계속 움직이기를 바꿀 때 처음 자리·크기로 되돌리지 않게
 */
export function rebase(
  target: Movable,
  patch: Partial<{ x: number; y: number; sx: number; sy: number }>,
): void {
  const t = target as Movable & {
    getData(k: string): unknown;
    setData(k: string, v: unknown): void;
  };
  const b = t.getData('motionBase') as ReturnType<typeof base> | undefined;
  if (b) t.setData('motionBase', { ...b, ...patch });
}

/** 계속 움직이기 (멈춘 장면의 숨쉬기, 살아난 뒤의 둥실·흔들 등). 멈추려면 돌려준 tween을 remove. */
export function startLoop(
  scene: Phaser.Scene,
  holder: Movable,
  name: string,
  spec: Record<string, unknown> = {},
): Phaser.Tweens.Tween | null {
  const p = presetParams(config, name, spec);
  const b = base(holder);
  const phase = Math.random(); // 모두 똑같이 움직이지 않게 시작 위치만 다르게
  const half = ((p.period_sec ?? 2.4) * 1000) / 2;
  switch (name) {
    case 'breathe': {
      const s = p.scale ?? 0.02;
      return scene.tweens.add({
        targets: holder,
        scaleX: b.sx * (1 + s),
        scaleY: b.sy * (1 + s),
        duration: half,
        ease: 'Sine.easeInOut',
        yoyo: true,
        repeat: -1,
        delay: phase * half,
      });
    }
    case 'bob':
      return scene.tweens.add({
        targets: holder,
        y: b.y - (p.amp_px ?? 12),
        duration: half,
        ease: 'Sine.easeInOut',
        yoyo: true,
        repeat: -1,
        delay: phase * half,
      });
    case 'sway': {
      const deg = p.deg ?? 3;
      holder.setAngle(b.angle - deg);
      return scene.tweens.add({
        targets: holder,
        angle: b.angle + deg,
        duration: half,
        ease: 'Sine.easeInOut',
        yoyo: true,
        repeat: -1,
        delay: phase * half,
      });
    }
    case 'squash':
    case 'pop': {
      // 한 번 움직이는 프리셋을 계속 쓰면 잠깐씩 쉬면서 되풀이
      const o = name === 'pop' ? (p.overshoot ?? 1.2) : 1 + (p.amount ?? 0.15);
      return scene.tweens.add({
        targets: holder,
        scaleX: b.sx * o,
        scaleY: b.sy * (name === 'pop' ? o : 2 - o),
        duration: ((p.dur_sec ?? 0.3) * 1000) / 2,
        yoyo: true,
        repeat: -1,
        repeatDelay: 1500,
        delay: phase * 1500,
      });
    }
    case 'spin': {
      // 계속 빙글 (v0.18 1-3 물레 바퀴): 받침 안의 그림을 가운데 축으로 돌린다
      const img = (holder as Phaser.GameObjects.Container).list?.[0] as
        | (Movable & Phaser.GameObjects.Components.Origin)
        | undefined;
      if (!img || !('setOrigin' in img)) return null;
      centerPivot(img);
      return scene.tweens.add({
        targets: img,
        angle: img.angle + 360,
        duration: (p.period_sec ?? 1.2) * 1000,
        ease: 'Linear',
        repeat: -1,
      });
    }
    default:
      return null;
  }
}

/** 계속 움직이기를 멈추고 제자리로 */
export function stopLoop(tw: Phaser.Tweens.Tween | null | undefined, holder: Movable): void {
  tw?.remove();
  const b = base(holder);
  holder.setScale(b.sx, b.sy).setAngle(b.angle).setPosition(b.x, b.y);
}
