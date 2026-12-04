import Phaser from 'phaser';
import { config, versionLabel } from '../app/config';
import { content } from '../app/content';
import { voice } from '../app/voice';
import { attachDevCorner } from '../dev/dev-menu';
import { enterFullscreen } from '../platform/fullscreen';
import { requestPersist } from '../storage/db';
import { progress } from '../storage/save';
import { VOICE_CREDIT } from '../ui/credits';
import { theme } from '../ui/theme';
import { ensureTexture, imageButton, ripple } from '../ui/widgets';

/**
 * 시작 화면: 제목 + "시작!" (설계안 5절). 아무 데나 눌러도 챕터 지도로 간다 (기획안 v0.12).
 * 첫 탭에 소리 켜기 + 전체화면 + 저장 보존 요청. 왼쪽 위 구석 3초 = 형 메뉴.
 * 나중에는 서재가 이 자리를 대신한다.
 */
export class StartScreen extends Phaser.Scene {
  constructor() {
    super('start');
  }

  create(): void {
    const { design_width: w, design_height: h } = config.screen;
    const ui = config.ui;
    // 서재 그림 (그림 3차) — 가운데 빈 책장 칸에 제목 리본과 시작 버튼
    this.add
      .image(0, 0, ensureTexture(this, 'ui_library_bg', w, h))
      .setOrigin(0)
      .setDisplaySize(w, h);
    const rw = ui.title_ribbon_w;
    const rh = rw * (450 / 1200);
    const ribbonY = h * 0.35;
    this.add
      .image(w / 2, ribbonY, ensureTexture(this, 'ui_title_ribbon', rw, rh))
      .setDisplaySize(rw, rh);
    this.add
      .text(w / 2, ribbonY - rh * 0.08, '동화책 구조대', {
        fontFamily: theme.font,
        fontSize: `${ui.title_font_px * 0.75}px`,
        fontStyle: 'bold',
        color: theme.ink,
      })
      .setOrigin(0.5);

    const go = () => {
      enterFullscreen(this);
      voice.unlock();
      void requestPersist();
      // 챕터가 여러 개가 되면 서재에서 고른다. 지금은 첫 챕터 지도로.
      // 그 챕터의 프롤로그를 아직 안 봤으면 프롤로그부터 (처음 켤 때 한 번만, 형 결정 2026-12-04)
      const ch = content.chapters[0];
      const toMap = { key: 'map', data: { chapterId: ch?.id } };
      if (ch?.prologue && !progress().seen.includes(ch.prologue))
        this.scene.start('story', { storyId: ch.prologue, next: toMap });
      else this.scene.start(toMap.key, toMap.data);
    };
    imageButton(this, w / 2, h * 0.64, ui.play_button_px, 'ui_btn_play', go);

    // 새 버전이 떴는지 형이 확인하는 글자
    this.add
      .text(w - ui.margin_px, h - ui.margin_px, versionLabel, {
        fontFamily: theme.font,
        fontSize: `${ui.small_font_px}px`,
        color: theme.ink,
      })
      .setOrigin(1, 1)
      .setAlpha(0.5);

    // 출처 표시 (타입캐스트 무료 플랜 필수): 아래쪽 가운데에 작게, 링크 없이 글자만 (읽히게 옅은 종이 띠 위)
    const credit = this.add
      .text(w / 2, h - ui.margin_px, VOICE_CREDIT.join('\n'), {
        fontFamily: theme.font,
        fontSize: `${ui.credit_font_px}px`,
        color: theme.ink,
        align: 'center',
        lineSpacing: 6,
      })
      .setOrigin(0.5, 1)
      .setAlpha(0.75);
    this.add
      .rectangle(
        w / 2,
        credit.y - credit.height / 2,
        credit.width + 60,
        credit.height + 24,
        theme.panel,
        0.7,
      )
      .setDepth(0.5);
    credit.setDepth(1);

    // 형 메뉴: 왼쪽 위 구석을 길게 누르기 (형만 아는 숨은 버튼)
    attachDevCorner(this);

    // 빈 곳을 눌러도 시작 (형 메뉴 구석에서 시작한 누름·형 메뉴가 열린 동안은 빼고)
    this.input.on('pointerup', (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      const corner = config.dev.corner_px;
      if (p.downX < corner && p.downY < corner) return;
      if (over.length > 0) return;
      ripple(this, p.x, p.y);
      go();
    });
  }
}
