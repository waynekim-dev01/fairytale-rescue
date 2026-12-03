import Phaser from 'phaser';
import { config, versionLabel } from '../app/config';
import { enterFullscreen } from '../platform/fullscreen';

/**
 * 시작 화면 (1단계 뼈대).
 * 지금은 16:10 화면, 제목, 버전 번호만 있다. 장면 고르기는 4단계에서 붙는다.
 * 첫 탭에 전체화면을 켜고, 어디를 눌러도 작은 동그라미로 반응한다 (모든 입력에 반응).
 */
export class StartScreen extends Phaser.Scene {
  constructor() {
    super('start');
  }

  create(): void {
    const { design_width: w, design_height: h } = config.screen;
    const ui = config.ui;

    // 종이 느낌의 연한 회색 바탕 (멈춘 동화책 느낌)
    this.add.rectangle(0, 0, w, h, 0xe9e5dc).setOrigin(0);

    this.add
      .text(w / 2, h * 0.4, '동화책 구조대', {
        fontFamily: 'sans-serif',
        fontSize: `${ui.title_font_px}px`,
        fontStyle: 'bold',
        color: '#4a4640',
      })
      .setOrigin(0.5);

    this.add
      .text(w / 2, h * 0.58, '화면을 톡 눌러 봐!', {
        fontFamily: 'sans-serif',
        fontSize: `${ui.button_font_px}px`,
        color: '#7a756c',
      })
      .setOrigin(0.5);

    // 새 버전이 떴는지 형이 확인하는 글자
    this.add
      .text(w - ui.margin_px, h - ui.margin_px, versionLabel, {
        fontFamily: 'sans-serif',
        fontSize: `${ui.small_font_px}px`,
        color: '#9a958c',
      })
      .setOrigin(1, 1);

    this.input.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      enterFullscreen(this);
      this.ripple(pointer.x, pointer.y);
    });
  }

  /** 누른 자리에 퍼지는 동그라미 */
  private ripple(x: number, y: number): void {
    const ui = config.ui;
    const circle = this.add.circle(x, y, ui.tap_ripple_px / 2, 0xffffff, 0.6);
    this.tweens.add({
      targets: circle,
      scale: 2,
      alpha: 0,
      duration: ui.tap_ripple_sec * 1000,
      ease: 'Quad.easeOut',
      onComplete: () => circle.destroy(),
    });
  }
}
