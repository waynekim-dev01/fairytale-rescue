import type Phaser from 'phaser';
import { config, versionLabel } from '../app/config';
import { deviceVoice, voice } from '../app/voice';
import { SubtitleView } from '../audio/subtitle-view';
import { theme } from '../ui/theme';
import { textButton } from '../ui/widgets';
import { devState } from './dev-state';

/**
 * 형 메뉴 (형만 아는 숨은 버튼) — 시작 화면 왼쪽 위 구석을 3초 길게 누르면 열린다.
 * 장면 안에서는 열리지 않는다 (아이가 우연히 열 일이 적게).
 * 지금: 음성 확인, 라벨 켜기·끄기, 프레임 표시, 버전. 12단계에서 기록 내려받기가 더해진다.
 */
export function attachDevCorner(scene: Phaser.Scene): void {
  const { corner_px, corner_hold_sec } = config.dev;
  const zone = scene.add
    .zone(0, 0, corner_px, corner_px)
    .setOrigin(0)
    .setInteractive()
    .setDepth(9000);
  // 게임 시계가 아니라 브라우저 시계로 잰다 (게임 화면이 버벅여도 3초가 3초가 되게)
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => {
    if (timer) clearTimeout(timer);
    timer = undefined;
  };
  zone.on('pointerdown', () => {
    cancel();
    timer = setTimeout(() => {
      timer = undefined;
      if (scene.scene.isActive()) openDevMenu(scene);
    }, corner_hold_sec * 1000);
  });
  zone.on('pointerup', cancel);
  zone.on('pointerout', cancel);
  scene.events.once('shutdown', cancel);
}

export function openDevMenu(scene: Phaser.Scene): void {
  const { design_width: W, design_height: H } = config.screen;
  const ui = config.ui;
  const font = ui.button_font_px * 0.8;
  const items: Phaser.GameObjects.GameObject[] = [];
  const dim = scene.add.rectangle(0, 0, W, H, 0x000000, 0.45).setOrigin(0).setInteractive();
  const panel = scene.add.graphics();
  panel.fillStyle(theme.panel, 1).fillRoundedRect(W * 0.15, H * 0.08, W * 0.7, H * 0.84, 40);
  const title = scene.add
    .text(W / 2, H * 0.14, `형 메뉴  ·  ${versionLabel}`, {
      fontFamily: theme.font,
      fontSize: `${ui.button_font_px}px`,
      fontStyle: 'bold',
      color: theme.ink,
    })
    .setOrigin(0.5);
  const info = scene.add
    .text(W / 2, H * 0.62, '', {
      fontFamily: theme.font,
      fontSize: `${ui.small_font_px}px`,
      color: theme.ink,
      align: 'center',
      wordWrap: { width: W * 0.6 },
    })
    .setOrigin(0.5, 0);
  const subs = new SubtitleView(scene, 9600);
  items.push(dim, panel, title, info);

  const close = () => {
    voice.detach();
    for (const o of items) o.destroy();
  };

  const bw = W * 0.28;
  const bh = ui.button_font_px * 1.9;
  const labelsText = () => `라벨: ${devState.labels ? '켜짐' : '꺼짐'}`;

  items.push(
    textButton(scene, W * 0.35, H * 0.3, bw, bh, '음성 확인', font, () => {
      const v = deviceVoice.info();
      info.setText(
        v.supported
          ? v.name
            ? `한국어 목소리: ${v.name} (${v.lang})\n기기 안 목소리: ${v.local ? '예 — 인터넷 없이 될 가능성 높음' : '아니오 — 인터넷이 필요할 수 있음'}\n전체 목소리 ${v.total}개\n→ 비행기 모드에서도 한 번 더 눌러 보세요`
            : `한국어 목소리가 없어요 (전체 ${v.total}개). 자막만 나옵니다.\n태블릿 설정의 "글자 읽어주기"에서 한국어 음성 데이터를 받을 수 있어요 [확인필요]`
          : '이 브라우저는 기기 음성을 지원하지 않아요. 자막만 나옵니다.',
      );
      voice.attach(subs);
      voice.unlock();
      void voice.sayText(
        '안녕! 나는 종이 부엉이 부기야. 같이 동화책을 고쳐 볼까?',
        '안녕! 나는 부기야',
      );
    }),
    textButton(scene, W * 0.65, H * 0.3, bw, bh, labelsText(), font, () => {
      devState.setLabels(!devState.labels);
      close();
      openDevMenu(scene);
    }),
    textButton(
      scene,
      W * 0.35,
      H * 0.47,
      bw,
      bh,
      `프레임: ${devState.fps ? '켜짐' : '꺼짐'}`,
      font,
      () => {
        devState.setFps(!devState.fps);
        close();
        openDevMenu(scene);
      },
    ),
    textButton(scene, W * 0.65, H * 0.47, bw, bh, '닫기', font, close),
  );
  for (const o of items) (o as unknown as Phaser.GameObjects.Components.Depth).setDepth?.(9500);
}
