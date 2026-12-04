import Phaser from 'phaser';
import { config } from '../app/config';
import { tweenAsync } from '../motion/tween';
import { ensureTexture } from '../ui/widgets';

/** 끄는 도구 깊이: 가방(1000번대) 위, 자막 아래 */
const GHOST_DEPTH = 1010;

/**
 * 끌어다 놓기의 화면 쪽 (기획안 v0.15 R6, 설계안 5-2절 ①): 손가락을 따라오는 도구 그림과
 * 손가락 아래 물체 밝히기. 무엇을 할지는 logic/drag.ts, 실행은 장면 진행자가 한다.
 *
 * 밝히기는 **무엇이든 똑같이** 한다 — 정답인지 엔진이 보지 않는다(정답만 밝아지면 안 됨).
 */
export class ToolDrag {
  private ghost?: Phaser.GameObjects.Image;
  private lit?: Phaser.GameObjects.Image;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly layer: Phaser.GameObjects.Layer,
  ) {
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.cancel());
  }

  get active(): boolean {
    return this.ghost !== undefined;
  }

  /** 끌기 시작: 도구 그림이 손가락 조금 위에 나타난다 */
  start(iconKey: string, x: number, y: number): void {
    this.cancel();
    const size = config.bag.icon_px * config.drag.ghost_scale;
    this.ghost = this.scene.add
      .image(x, y - config.drag.ghost_offset_px, ensureTexture(this.scene, iconKey, 256, 256))
      .setDisplaySize(size, size)
      .setDepth(GHOST_DEPTH);
    this.layer.add(this.ghost);
  }

  move(x: number, y: number): void {
    this.ghost?.setPosition(x, y - config.drag.ghost_offset_px);
  }

  /** 손가락 아래 물체 하나를 살짝 밝게 (null이면 끔) */
  highlight(target: Phaser.GameObjects.Image | null): void {
    if (this.lit === target) return;
    this.unlight();
    if (!target) return;
    const g = Math.round(255 * config.drag.hover_brighten);
    target.setTint((g << 16) | (g << 8) | g).setTintMode(Phaser.TintModes.ADD);
    this.lit = target;
  }

  /** 가방 칸으로 톡 돌아간다 (빈 곳에 놓음 — 실패 아님, 소리 없음) */
  async returnTo(x: number, y: number): Promise<void> {
    const g = this.take();
    if (!g) return;
    await tweenAsync(this.scene, {
      targets: g,
      x,
      y,
      duration: config.drag.return_sec * 1000,
      ease: 'Quad.easeOut',
    });
    g.destroy();
  }

  /** 놓은 자리로 쏙 들어가며 사라진다 (대상에 쓰기·합치기·냄비) */
  async dropInto(x: number, y: number): Promise<void> {
    const g = this.take();
    if (!g) return;
    await tweenAsync(this.scene, {
      targets: g,
      x,
      y,
      scale: g.scale * 0.3,
      alpha: 0,
      duration: config.drag.return_sec * 1000,
      ease: 'Quad.easeIn',
    });
    g.destroy();
  }

  cancel(): void {
    this.take()?.destroy();
  }

  private take(): Phaser.GameObjects.Image | undefined {
    this.unlight();
    const g = this.ghost;
    this.ghost = undefined;
    return g;
  }

  private unlight(): void {
    const t = this.lit;
    this.lit = undefined;
    if (t?.active) t.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
  }
}
