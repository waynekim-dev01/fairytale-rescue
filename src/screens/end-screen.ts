import Phaser from 'phaser';
import { config } from '../app/config';
import { content } from '../app/content';
import { theme } from '../ui/theme';
import { ripple, textButton } from '../ui/widgets';

/** 장면 끝 화면: 다시 하기 / 처음으로 (설계안 5절) */
export class EndScreen extends Phaser.Scene {
  private sceneId = '';

  constructor() {
    super('end');
  }

  init(data: { sceneId: string }): void {
    this.sceneId = data.sceneId;
  }

  create(): void {
    const { design_width: w, design_height: h } = config.screen;
    const ui = config.ui;
    const s = content.scenes.find((x) => x.id === this.sceneId);
    this.add.rectangle(0, 0, w, h, theme.paper).setOrigin(0);
    this.add
      .text(w / 2, h * 0.28, s ? `${s.title} — 해냈어!` : '해냈어!', {
        fontFamily: theme.font,
        fontSize: `${ui.title_font_px * 0.7}px`,
        fontStyle: 'bold',
        color: theme.ink,
      })
      .setOrigin(0.5);
    const bw = ui.end_button_px * 2;
    const bh = ui.end_button_px;
    textButton(this, w / 2 - bw * 0.6, h * 0.6, bw, bh, '다시 하기', ui.button_font_px, () => {
      this.scene.start('scene', { sceneId: this.sceneId });
    });
    textButton(this, w / 2 + bw * 0.6, h * 0.6, bw, bh, '처음으로', ui.button_font_px, () => {
      this.scene.start('start');
    });
    this.input.on('pointerup', (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (over.length === 0) ripple(this, p.x, p.y);
    });
  }
}
