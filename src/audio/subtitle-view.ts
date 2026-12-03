import type Phaser from 'phaser';
import { config } from '../app/config';
import { theme } from '../ui/theme';
import type { SubtitleSink } from './voice';

/**
 * 자막: 화면 아래 1/5 자리, 한 줄, 큰 글씨 (CLAUDE.md, 기획안 2장).
 * 가방 띠를 뺀 무대 가운데에 띄운다.
 */
export class SubtitleView implements SubtitleSink {
  private readonly box: Phaser.GameObjects.Container;
  private readonly bg: Phaser.GameObjects.Graphics;
  private readonly text: Phaser.GameObjects.Text;
  private token = 0;
  private timer?: Phaser.Time.TimerEvent;

  constructor(
    private readonly scene: Phaser.Scene,
    depth = 5000,
    layer?: Phaser.GameObjects.Layer,
  ) {
    const { design_width: W, design_height: H, subtitle_band } = config.screen;
    const { bag, subtitle } = config;
    const stageX0 = bag.side === 'left' ? bag.width_px : 0;
    const stageW = W - bag.width_px;
    const band = H * subtitle_band;
    this.bg = scene.add.graphics();
    this.text = scene.add
      .text(0, 0, '', {
        fontFamily: theme.font,
        fontSize: `${subtitle.font_px}px`,
        fontStyle: 'bold',
        color: theme.ink,
      })
      .setOrigin(0.5);
    this.box = scene.add
      .container(stageX0 + stageW / 2, H - band / 2, [this.bg, this.text])
      .setDepth(depth)
      .setVisible(false);
    layer?.add(this.box);
  }

  show(line: string): number {
    this.timer?.remove();
    this.text.setText(line);
    const padX = config.subtitle.font_px * 0.6;
    const padY = config.subtitle.font_px * 0.3;
    const w = this.text.width + padX * 2;
    const h = this.text.height + padY * 2;
    this.bg.clear();
    this.bg.fillStyle(0xffffff, 0.88).fillRoundedRect(-w / 2, -h / 2, w, h, h / 2);
    this.box.setVisible(true).setAlpha(1);
    this.token += 1;
    return this.token;
  }

  hideLater(token: number, afterMs: number): void {
    if (token !== this.token) return;
    this.timer?.remove();
    this.timer = this.scene.time.delayedCall(afterMs, () => {
      if (token === this.token) this.box.setVisible(false);
    });
  }
}
