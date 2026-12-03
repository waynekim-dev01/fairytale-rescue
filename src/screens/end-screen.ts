import Phaser from 'phaser';
import { config } from '../app/config';
import { content } from '../app/content';
import { playSfx } from '../audio/sfx';
import { ENGINE_SFX } from '../content/required';
import { stamps } from '../logic/progress';
import { burst } from '../motion/particles';
import { progress } from '../storage/save';
import { theme } from '../ui/theme';
import { ensureTexture, ripple, textButton } from '../ui/widgets';
import type { MapReturn } from './map-screen';

/**
 * 장면 끝 화면 (설계안 5·5-1절): "해냈어!" + 이 장소의 찾은 방법 도장 칸.
 * 새로 찾은 방법이면 그 도장이 "쾅" 찍힌다. 다시 하기(다른 방법 찾기) / 지도로.
 */
export class EndScreen extends Phaser.Scene {
  private ret: MapReturn = { sceneId: '', firstClear: false, newStamp: false };
  private fx!: Phaser.GameObjects.Layer;

  constructor() {
    super('end');
  }

  init(data: Partial<MapReturn> & { sceneId: string }): void {
    this.ret = { sceneId: data.sceneId, firstClear: !!data.firstClear, newStamp: !!data.newStamp };
  }

  create(): void {
    const { design_width: w, design_height: h } = config.screen;
    const ui = config.ui;
    const s = content.scenes.find((x) => x.id === this.ret.sceneId);
    this.add.rectangle(0, 0, w, h, theme.paper).setOrigin(0);
    this.fx = this.add.layer().setDepth(100);
    this.add
      .text(w / 2, h * 0.2, s ? `${s.title} — 해냈어!` : '해냈어!', {
        fontFamily: theme.font,
        fontSize: `${ui.title_font_px * 0.7}px`,
        fontStyle: 'bold',
        color: theme.ink,
      })
      .setOrigin(0.5);

    if (s) this.stampRow(s.id, h * 0.43);

    const bw = ui.end_button_px * 2;
    const bh = ui.end_button_px;
    textButton(this, w / 2 - bw * 0.6, h * 0.72, bw, bh, '다시 하기', ui.button_font_px, () => {
      this.scene.start('scene', { sceneId: this.ret.sceneId });
    });
    textButton(this, w / 2 + bw * 0.6, h * 0.72, bw, bh, '지도로', ui.button_font_px, () => {
      this.scene.start('map', { chapterId: s?.chapter, from: this.ret });
    });
    this.input.on('pointerup', (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (over.length === 0) ripple(this, p.x, p.y);
    });
  }

  /** 도장 칸: 정답 칸 + 숨은 정답 칸(★). 방금 찾은 방법은 크게 떨어지며 "쾅" */
  private stampRow(sceneId: string, y: number): void {
    const scene = content.scenes.find((x) => x.id === sceneId);
    if (!scene) return;
    const pr = progress();
    const st = stamps(pr, scene);
    const slots = [
      ...st.regular.map((id) => ({ id, hidden: false })),
      ...st.hidden.map((id) => ({ id, hidden: true })),
    ];
    const size = config.ui.end_stamp_px;
    const step = size * 1.25;
    const x0 = config.screen.design_width / 2 - ((slots.length - 1) * step) / 2;
    const newest = this.ret.newStamp ? pr.scenes[sceneId]?.found.at(-1) : undefined;
    slots.forEach((slot, i) => {
      const x = x0 + i * step;
      this.add.image(x, y, ensureTexture(this, 'ui_stamp_slot')).setDisplaySize(size, size);
      if (!slot.id) return;
      const img = this.add
        .image(x, y, ensureTexture(this, slot.hidden ? 'ui_stamp_hidden' : 'ui_stamp'))
        .setDisplaySize(size * 0.92, size * 0.92);
      if (slot.id === newest) {
        // 새 도장: 크게 위에서 떨어지며 쾅
        const sx = img.scaleX;
        img.setScale(sx * 2.4).setAlpha(0);
        this.tweens.add({
          targets: img,
          scale: sx,
          alpha: 1,
          delay: 400,
          duration: 380,
          ease: 'Back.easeIn',
          onComplete: () => {
            playSfx(ENGINE_SFX.win);
            burst(this, this.fx, 'sparkle', x, y, 'some');
          },
        });
      }
    });
  }
}
