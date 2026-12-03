import Phaser from 'phaser';
import { config } from '../app/config';
import { content } from '../app/content';
import { REQUIRED_ASSETS } from '../content/required';
import { PARTICLE_KINDS, particleAssetId } from '../motion/catalog';
import { loadSave } from '../storage/save';
import { theme } from '../ui/theme';

/**
 * 불러오기 화면: 공용 그림(주인공·부기·냄비·파티클)과 시작 화면의 장면 그림을 불러온다.
 * 장면 데이터 형식이 틀렸으면 (check-content가 먼저 막지만) 무엇이 틀렸는지 보여 준다.
 */
export class BootScreen extends Phaser.Scene {
  constructor() {
    super('boot');
  }

  preload(): void {
    const ids = new Set<string>([
      ...REQUIRED_ASSETS,
      ...PARTICLE_KINDS.map((k) => particleAssetId(k)),
      ...content.scenes.map((s) => s.background),
    ]);
    for (const id of ids) {
      const a = content.assets.get(id);
      if (a?.kind === 'image') this.load.image(id, a.url);
    }
  }

  create(): void {
    if (content.errors.length > 0 || content.scenes.length === 0) {
      this.showErrors(content.errors.length > 0 ? content.errors : ['장면 파일이 하나도 없어요.']);
      return;
    }
    // 저장(형 메뉴 설정·진행)을 불러온 뒤 시작 화면으로 — 옛 버전이면 여기서 바꿈
    void loadSave().finally(() => this.scene.start('start'));
  }

  /** 개발용 오류 안내 (아이가 볼 일은 없다 — 배포 전에 검사가 막는다) */
  private showErrors(errors: string[]): void {
    const { design_width: w, design_height: h } = config.screen;
    this.add.rectangle(0, 0, w, h, theme.paper).setOrigin(0);
    this.add
      .text(80, 80, `장면 데이터에 문제가 있어요 (npm run check-content)\n\n${errors.join('\n')}`, {
        fontFamily: theme.font,
        fontSize: `${config.ui.small_font_px}px`,
        color: theme.ink,
        wordWrap: { width: w - 160 },
      })
      .setOrigin(0);
  }
}
