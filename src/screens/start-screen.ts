import Phaser from 'phaser';
import { config, versionLabel } from '../app/config';
import { content } from '../app/content';
import { voice } from '../app/voice';
import type { Scene } from '../content/schema/scene';
import { attachDevCorner } from '../dev/dev-menu';
import { cardXs, fitScale } from '../logic/layout';
import { enterFullscreen } from '../platform/fullscreen';
import { requestPersist } from '../storage/db';
import { theme } from '../ui/theme';
import { ensureTexture, ripple } from '../ui/widgets';

/**
 * 시작 화면 (지시서 9번): 장면을 고르는 아주 단순한 화면.
 * 장면 카드는 content/ 에서 자동으로 찾은 장면마다 하나씩 생긴다 (장면을 더해도 코드는 그대로).
 * 나중에는 서재·지도가 이 자리를 대신한다 (설계안 5절).
 */
export class StartScreen extends Phaser.Scene {
  constructor() {
    super('start');
  }

  create(): void {
    const { design_width: w, design_height: h } = config.screen;
    const ui = config.ui;
    this.add.rectangle(0, 0, w, h, theme.paper).setOrigin(0);

    this.add
      .text(w / 2, h * 0.14, '동화책 구조대', {
        fontFamily: theme.font,
        fontSize: `${ui.title_font_px}px`,
        fontStyle: 'bold',
        color: theme.ink,
      })
      .setOrigin(0.5);

    const scenes = content.scenes;
    const xs = cardXs(scenes.length, ui.card_w, ui.card_gap_px, w);
    scenes.forEach((s, i) => {
      this.card(s, xs[i] ?? w / 2, h * 0.55);
    });

    // 새 버전이 떴는지 형이 확인하는 글자
    this.add
      .text(w - ui.margin_px, h - ui.margin_px, versionLabel, {
        fontFamily: theme.font,
        fontSize: `${ui.small_font_px}px`,
        color: theme.inkFaint,
      })
      .setOrigin(1, 1);

    // 형 메뉴: 왼쪽 위 구석을 길게 누르기 (형만 아는 숨은 버튼)
    attachDevCorner(this);

    // 빈 곳을 눌러도 반응 + 첫 탭에 전체화면
    this.input.on('pointerup', (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      enterFullscreen(this);
      voice.unlock();
      void requestPersist();
      if (over.length === 0) ripple(this, p.x, p.y);
    });
  }

  /** 장면 카드: 장면 그림 + "1-2 가시덤불" */
  private card(s: Scene, x: number, y: number): void {
    const ui = config.ui;
    const cw = ui.card_w;
    const ch = ui.card_h;
    const g = this.add.graphics();
    g.fillStyle(0xffffff, 1).fillRoundedRect(-cw / 2, -ch / 2, cw, ch, 40);
    g.lineStyle(8, theme.panelLine, 1).strokeRoundedRect(-cw / 2, -ch / 2, cw, ch, 40);
    const key = ensureTexture(this, s.background);
    const img = this.add.image(0, -ch * 0.1, key);
    img.setScale(fitScale(img.width, img.height, cw - 60, ch * 0.62));
    const chapterNo = Number(s.chapter.slice(2));
    const title = this.add
      .text(0, ch * 0.36, `${chapterNo}-${s.scene_no}  ${s.title}`, {
        fontFamily: theme.font,
        fontSize: `${ui.card_font_px}px`,
        fontStyle: 'bold',
        color: theme.ink,
      })
      .setOrigin(0.5);
    const c = this.add.container(x, y, [g, img, title]).setSize(cw, ch);
    c.setInteractive(
      new Phaser.Geom.Rectangle(0, 0, cw, ch), // 묶음의 터치 영역은 왼쪽 위가 (0, 0)
      Phaser.Geom.Rectangle.Contains,
    );
    c.on('pointerup', () => {
      enterFullscreen(this);
      voice.unlock();
      this.tweens.add({
        targets: c,
        scale: 0.95,
        duration: 90,
        yoyo: true,
        onComplete: () => this.scene.start('scene', { sceneId: s.id }),
      });
    });
  }
}
