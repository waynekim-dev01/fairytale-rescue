import Phaser from 'phaser';
import { config } from '../app/config';
import { content } from '../app/content';
import { voice } from '../app/voice';
import { playSfx } from '../audio/sfx';
import { SubtitleView } from '../audio/subtitle-view';
import { COMMON_LINES, ENGINE_SFX } from '../content/required';
import { stamps } from '../logic/progress';
import { burst } from '../motion/particles';
import { progress } from '../storage/save';
import { sayThenGo } from '../ui/say-then';
import { theme } from '../ui/theme';
import { ensureTexture, imageButton, ripple } from '../ui/widgets';
import type { MapReturn } from './map-screen';
import { afterTurn, changeScreen } from './transition';

/**
 * 장면 끝 화면 (설계안 5·5-1절): "해냈어!" + 이 장소의 찾은 방법 도장 칸.
 * 새로 찾은 방법이면 그 도장이 "쾅" 찍힌다. 다시 하기(다른 방법 찾기) / 지도로.
 */
export class EndScreen extends Phaser.Scene {
  private ret: MapReturn = { sceneId: '', firstClear: false, newStamp: false };
  private fx!: Phaser.GameObjects.Layer;
  /** 챕터 결말 그림 (v0.18 1-5): 장면 화면이 찍어 넘긴 사진의 그림 열쇠 */
  private ending?: string;
  private chapterFirst = false;

  constructor() {
    super('end');
  }

  init(
    data: Partial<MapReturn> & { sceneId: string; ending?: string; chapterFirst?: boolean },
  ): void {
    this.ret = { sceneId: data.sceneId, firstClear: !!data.firstClear, newStamp: !!data.newStamp };
    this.ending = data.ending;
    this.chapterFirst = !!data.chapterFirst;
  }

  create(): void {
    const { design_width: w, design_height: h } = config.screen;
    const ui = config.ui;
    const s = content.scenes.find((x) => x.id === this.ret.sceneId);
    // 종이 그림 (그림 3차)
    this.add
      .image(0, 0, ensureTexture(this, 'ui_page_bg', w, h))
      .setOrigin(0)
      .setDisplaySize(w, h);
    this.fx = this.add.layer().setDepth(100);
    voice.attach(new SubtitleView(this, 5000));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => voice.detach());
    if (this.ending && this.textures.exists(this.ending)) {
      this.endingPicture(this.ending);
    } else {
      this.add
        .text(w / 2, h * 0.2, s ? `${s.title} — 해냈어!` : '해냈어!', {
          fontFamily: theme.font,
          fontSize: `${ui.title_font_px * 0.7}px`,
          fontStyle: 'bold',
          color: theme.ink,
        })
        .setOrigin(0.5);
      if (s) this.stampRow(s.id, h * 0.43);
    }

    // 그림 버튼 (그림 3차): 누르면 부기가 말로 알려 준 뒤 넘어감. 버튼 아래 작은 글자도 둠
    const bs = ui.end_button_px;
    const gap = bs * 1.2;
    const cap = (text: string) => ({ text, fontPx: ui.caption_font_px });
    imageButton(
      this,
      w / 2 - gap,
      h * 0.72,
      bs,
      'ui_btn_replay',
      // 같은 장면 다시 하기는 짧게 흐려졌다 나타나기만 (매번 넘기면 지루함, 기획안 v0.19)
      sayThenGo(this, COMMON_LINES.btnReplay, () =>
        changeScreen(this, 'scene', { sceneId: this.ret.sceneId }, 'fade'),
      ),
      cap('다시 하기'),
    );
    imageButton(
      this,
      w / 2 + gap,
      h * 0.72,
      bs,
      'ui_btn_map',
      // 지도로 돌아갈 땐 책장을 거꾸로 (기획안 v0.19)
      sayThenGo(this, COMMON_LINES.btnMap, () =>
        changeScreen(this, 'map', { chapterId: s?.chapter, from: this.ret }, 'page-back'),
      ),
      cap('지도로'),
    );
    this.input.on('pointerup', (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (over.length === 0) ripple(this, p.x, p.y);
    });
  }

  /**
   * 챕터 결말 (v0.18 1-5): 결말 그림(장면 마지막 화면 사진)을 액자처럼 크게 + 챕터 도장 "쾅".
   * 처음 끝냈을 때만 도장이 위에서 떨어지고, 다시 할 때는 이미 찍혀 있다.
   */
  private endingPicture(key: string): void {
    const { design_width: w, design_height: h } = config.screen;
    const ui = config.ui;
    const pw = ui.ending_w_px;
    const ph = (pw * h) / w;
    const cy = h * 0.33;
    this.add.rectangle(w / 2, cy, pw + 40, ph + 40, 0xffffff).setStrokeStyle(8, theme.panelLine);
    this.add.image(w / 2, cy, key).setDisplaySize(pw, ph);
    const size = ui.chapter_stamp_px;
    const stamp = this.add
      .image(
        w / 2 + pw / 2 - size * 0.35,
        cy + ph / 2 - size * 0.35,
        ensureTexture(this, 'ui_stamp'),
      )
      .setDisplaySize(size, size)
      .setAngle(-12);
    if (this.chapterFirst) {
      const sx = stamp.scaleX;
      stamp.setScale(sx * 2.4).setAlpha(0);
      // 책장을 다 넘긴 뒤에 도장 "쾅" (기획안 v0.19)
      void afterTurn().then(() => {
        if (!this.scene.isActive()) return;
        this.tweens.add({
          targets: stamp,
          scale: sx,
          alpha: 1,
          delay: 600,
          duration: 420,
          ease: 'Back.easeIn',
          onComplete: () => {
            playSfx(ENGINE_SFX.win);
            burst(this, this.fx, 'sparkle', stamp.x, stamp.y, 'many');
          },
        });
      });
    }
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
