import type Phaser from 'phaser';
import { appVersion, config, versionLabel } from '../app/config';
import { content } from '../app/content';
import { deviceVoice, voice } from '../app/voice';
import { SubtitleView } from '../audio/subtitle-view';
import { downloadJson } from '../platform/download';
import { getLogs, persisted } from '../storage/db';
import { exportBundle, logFileName, playtestStats, summarize } from '../storage/log-format';
import { playLogger } from '../storage/play-log';
import { resetProgress } from '../storage/save';
import { theme } from '../ui/theme';
import { textButton } from '../ui/widgets';
import { devState, LABEL_MODE_NAMES, SUBTITLE_MODE_NAMES } from './dev-state';

/**
 * 형 메뉴 (형만 아는 숨은 버튼) — 시작 화면 왼쪽 위 구석을 3초 길게 누르면 열린다.
 * 장면 안에서는 열리지 않는다 (아이가 우연히 열 일이 적게).
 * 음성 확인, 라벨 켜기·끄기, 프레임 표시, 버전, 기록 내려받기·지우기, 장면별 요약(설계안 10절).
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
  panel.fillStyle(theme.panel, 1).fillRoundedRect(W * 0.1, H * 0.05, W * 0.8, H * 0.9, 40);
  const title = scene.add
    .text(W / 2, H * 0.1, `형 메뉴  ·  ${versionLabel}`, {
      fontFamily: theme.font,
      fontSize: `${ui.button_font_px}px`,
      fontStyle: 'bold',
      color: theme.ink,
    })
    .setOrigin(0.5);
  const textStyle = {
    fontFamily: theme.font,
    fontSize: `${ui.small_font_px}px`,
    color: theme.ink,
    align: 'center' as const,
    wordWrap: { width: W * 0.72 },
  };
  /** 버튼 결과 (음성 확인·내려받기 등) */
  const info = scene.add.text(W / 2, H * 0.6, '', textStyle).setOrigin(0.5, 0);
  /** 기록 상태 + 장면별 요약 */
  const summary = scene.add
    .text(W / 2, H * 0.67, '기록 읽는 중…', {
      ...textStyle,
      fontFamily: 'monospace',
      align: 'left',
    })
    .setOrigin(0.5, 0);
  const subs = new SubtitleView(scene, 9600);
  items.push(dim, panel, title, info, summary);

  const close = () => {
    voice.detach();
    for (const o of items) o.destroy();
  };
  const reopen = () => {
    close();
    openDevMenu(scene);
  };

  const bw = W * 0.3;
  const bh = ui.button_font_px * 1.45;
  const col = [W * 0.33, W * 0.67];
  const row = [H * 0.2, H * 0.31, H * 0.42, H * 0.53];
  let clearArmed = false;
  let resetArmed = false;

  items.push(
    textButton(scene, col[0] ?? 0, row[0] ?? 0, bw, bh, '음성 확인', font, () => {
      const v = deviceVoice.info();
      info.setText(
        v.supported
          ? v.name
            ? `한국어 목소리: ${v.name} (${v.lang})\n기기 안 목소리: ${v.local ? '예 — 인터넷 없이 될 가능성 높음' : '아니오 — 인터넷이 필요할 수 있음'}\n전체 목소리 ${v.total}개 → 비행기 모드에서도 한 번 더 눌러 보세요`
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
    textButton(
      scene,
      col[1] ?? 0,
      row[0] ?? 0,
      bw,
      bh,
      `라벨: ${LABEL_MODE_NAMES[devState.labelMode]}`,
      font,
      () => {
        devState.nextLabelMode();
        reopen();
      },
    ),
    textButton(
      scene,
      col[0] ?? 0,
      row[1] ?? 0,
      bw,
      bh,
      `프레임: ${devState.fps ? '켜짐' : '꺼짐'}`,
      font,
      () => {
        devState.setFps(!devState.fps);
        reopen();
      },
    ),
    textButton(scene, col[1] ?? 0, row[1] ?? 0, bw, bh, '닫기', font, close),
    // 자막: 소리 없을 때만 ↔ 늘 (기획안 v0.19 — 형이 대사를 확인할 때 "늘")
    textButton(
      scene,
      col[1] ?? 0,
      row[3] ?? 0,
      bw,
      bh,
      `자막: ${SUBTITLE_MODE_NAMES[devState.subtitleMode]}`,
      font,
      () => {
        devState.setSubtitleMode(devState.subtitleMode === 'always' ? 'fallback_only' : 'always');
        reopen();
      },
    ),
    textButton(scene, col[0] ?? 0, row[2] ?? 0, bw, bh, '기록 내려받기', font, () => {
      void (async () => {
        await playLogger()?.flush();
        const logs = await getLogs();
        const now = new Date();
        const name = logFileName(now);
        downloadJson(name, exportBundle(logs, appVersion, now));
        info.setText(
          `${name} (${logs.length}번 켠 기록)을 내려받았어요.\n태블릿: "내 파일 → 다운로드"에서 찾아요 [확인필요]`,
        );
      })();
    }),
  );
  const clearBtn = textButton(scene, col[1] ?? 0, row[2] ?? 0, bw, bh, '기록 지우기', font, () => {
    if (!clearArmed) {
      // 한 번 더 눌러야 지운다 (실수 방지)
      clearArmed = true;
      info.setText('정말 지울까요? "기록 지우기"를 한 번 더 누르면 모두 지워져요.');
      return;
    }
    void (async () => {
      await playLogger()?.reset();
      reopen();
    })();
  });
  items.push(clearBtn);
  // 진행 지우기: 깬 장면·도장·지도의 지금 장소를 처음으로 (플레이테스트 전에 형이 해 본 것 지우기)
  items.push(
    textButton(scene, col[0] ?? 0, row[3] ?? 0, bw, bh, '진행·도장 지우기', font, () => {
      if (!resetArmed) {
        resetArmed = true;
        info.setText(
          '정말 지울까요? 깬 장소와 도장이 모두 처음으로 돌아가요. 한 번 더 누르면 지워져요.',
        );
        return;
      }
      void (async () => {
        await resetProgress();
        reopen();
      })();
    }),
  );
  for (const o of items) (o as unknown as Phaser.GameObjects.Components.Depth).setDepth?.(9500);

  // 기록 상태 + 장면별 요약 (관찰 양식을 채울 때 참고, 설계안 10절)
  void (async () => {
    await playLogger()?.flush();
    const [logs, keep] = await Promise.all([getLogs(), persisted()]);
    const titles = new Map(
      content.scenes.map((s) => [s.id, `${Number(s.chapter.slice(2))}-${s.scene_no} ${s.title}`]),
    );
    const all = summarize(logs);
    const rows = all.slice(0, 6);
    const budgets = new Map(content.scenes.map((s) => [s.id, s.time_budget_sec]));
    const { playtest_over_budget: over, playtest_hint3_share: share } = config.log;
    const st = playtestStats(all, (id) => budgets.get(id), over);
    const lines = [
      `보존 요청: ${keep === null ? '모름' : keep ? '됨' : '안 됨'}  ·  저장된 기록: ${logs.length}번 켠 것  ·  끝낸 장면: ${all.length}판`,
      // 기획안 11장 플레이테스트 통과 기준 중 기록으로 셀 수 있는 두 가지
      `통과 기준: 푸는 시간이 목표 ${over}배 넘은 판 ${st.overBudget}/${st.plays}  ·  힌트 3단계 간 판 ${st.hint3}/${st.plays} (${Math.round(st.hint3Share * 100)}%, ${Math.round(share * 100)}% 이하면 통과)`,
      '',
      rows.length
        ? '최근 장면       시각   푸는 시간/목표 (전체)  최대 힌트  답'
        : '아직 끝낸 장면이 없어요.',
      ...rows.map(
        (r) =>
          `${(titles.get(r.scene) ?? r.scene).padEnd(10)}  ${r.at.slice(11, 16)}  ${String(r.solve_sec).padStart(6)}/${budgets.get(r.scene) ?? '?'}초 (${r.dur_sec}초)  ${String(r.hint_max).padStart(6)}단계  ${r.answer}`,
      ),
    ];
    if (summary.active) summary.setText(lines.join('\n'));
  })();
}
