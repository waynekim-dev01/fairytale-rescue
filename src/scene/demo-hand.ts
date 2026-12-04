import type Phaser from 'phaser';
import { config } from '../app/config';
import { tweenAsync } from '../motion/tween';
import { ensureTexture } from '../ui/widgets';

/** 시범 손 깊이: 가방·끄는 도구 위, 자막 아래 */
const HAND_DEPTH = 1020;

interface Pos {
  x: number;
  y: number;
}

/**
 * 시범 손 (기획안 v0.15 "처음 한 번만 하는 시범", 설계안 5-2절 ③④): 가리키는 손(ui_hand_point)이
 * 가방 도구를 끌어다 놓아 보이거나 가방을 톡톡 한다. 손가락 끝이 가리키는 자리다(그리기 시범 hand_draw와 같은 손).
 * 무엇을 어디로 옮길지는 장면 진행자가 정한다 — 이 손은 정답을 모른다.
 */
export class DemoHand {
  private hand?: Phaser.GameObjects.Image;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly layer: Phaser.GameObjects.Layer,
  ) {}

  /** 손이 from에서 도구를 집어 to로 끌고 가 놓는다. 끄는 동안 도구 그림이 손가락 위에 */
  async drag(from: Pos, to: Pos, iconKey: string): Promise<void> {
    const hand = await this.appear(from);
    await this.press(hand);
    const size = config.bag.icon_px * config.drag.ghost_scale;
    const off = config.drag.ghost_offset_px;
    const tool = this.scene.add
      .image(from.x, from.y - off, ensureTexture(this.scene, iconKey, 256, 256))
      .setDisplaySize(size, size)
      .setDepth(HAND_DEPTH - 1);
    this.layer.add(tool);
    const ms = config.demo.move_sec * 1000;
    await Promise.all([
      tweenAsync(this.scene, {
        targets: hand,
        x: to.x,
        y: to.y,
        duration: ms,
        ease: 'Sine.easeInOut',
      }),
      tweenAsync(this.scene, {
        targets: tool,
        x: to.x,
        y: to.y - off,
        duration: ms,
        ease: 'Sine.easeInOut',
      }),
    ]);
    // 손을 떼면 도구가 그 자리로 쏙
    await Promise.all([
      this.release(hand),
      tweenAsync(this.scene, {
        targets: tool,
        y: to.y,
        scale: tool.scale * 0.3,
        alpha: 0,
        duration: config.drag.return_sec * 1000,
        ease: 'Quad.easeIn',
      }),
    ]);
    tool.destroy();
    await this.vanish();
  }

  /** 손이 at을 times번 톡톡 (8초 조작 힌트: 가방) */
  async tap(at: Pos, times: number): Promise<void> {
    const hand = await this.appear(at);
    for (let i = 0; i < times; i++) {
      await this.press(hand);
      await this.release(hand);
    }
    await this.vanish();
  }

  cancel(): void {
    this.hand?.destroy();
    this.hand = undefined;
  }

  private async appear(at: Pos): Promise<Phaser.GameObjects.Image> {
    this.cancel();
    const ui = config.ui;
    const hand = this.scene.add
      .image(at.x, at.y, ensureTexture(this.scene, 'ui_hand_point'))
      .setOrigin(0.93, 0.1) // 손가락 끝
      .setDisplaySize(ui.hand_px, ui.hand_px * (393 / 400))
      .setDepth(HAND_DEPTH)
      .setAlpha(0);
    this.layer.add(hand);
    this.hand = hand;
    await tweenAsync(this.scene, { targets: hand, alpha: 1, duration: 200 });
    return hand;
  }

  private async press(hand: Phaser.GameObjects.Image): Promise<void> {
    await tweenAsync(this.scene, {
      targets: hand,
      scaleX: hand.scaleX * 0.88,
      scaleY: hand.scaleY * 0.88,
      duration: config.demo.press_sec * 1000,
      ease: 'Quad.easeOut',
    });
  }

  private async release(hand: Phaser.GameObjects.Image): Promise<void> {
    await tweenAsync(this.scene, {
      targets: hand,
      scaleX: hand.scaleX / 0.88,
      scaleY: hand.scaleY / 0.88,
      duration: config.demo.press_sec * 1000,
      ease: 'Quad.easeOut',
    });
  }

  private async vanish(): Promise<void> {
    const hand = this.hand;
    if (!hand) return;
    await tweenAsync(this.scene, {
      targets: hand,
      alpha: 0,
      duration: config.ui.hand_fade_sec * 1000,
    });
    if (this.hand === hand) this.cancel();
  }
}
