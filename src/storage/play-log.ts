import type Phaser from 'phaser';
import { appVersion, config } from '../app/config';
import { events } from '../app/events';
import { deviceVoice, voice } from '../app/voice';
import { clearLogs, pruneLogs, putLog } from './db';
import { LogBuilder, newSessionId, type PlayLog } from './log-format';

/** 모아 둔 기록을 저장하기까지 기다리는 시간 (장면이 끝나면 바로 저장) */
const SAVE_DELAY_MS = 2000;

/**
 * 플레이 기록기 (지시서 8번, 설계안 10절): 사건 알림판(events)을 그대로 받아 적어 기기에 저장한다.
 * 장면 시작·끝 시각, 힌트 단계, 모든 입력, 대사(어디서 나왔는지)가 들어간다.
 */
export class PlayLogger {
  private builder: LogBuilder;
  private timer?: number;
  private fpsSum = 0;
  private fpsN = 0;

  constructor(private readonly game: Phaser.Game) {
    this.builder = this.fresh();
    void pruneLogs(config.log.keep_sessions);
    events.on((e) => {
      this.builder.add(e, Date.now());
      if (e.ev === 'scene_end') void this.flush();
      else this.schedule();
    });
    voice.onLine = (row, src, lag) =>
      events.emit({ ev: 'line', id: row.id, src, speaker: row.speaker || undefined, lag_ms: lag });
    window.setInterval(() => this.sampleFps(), 1000);
    window.addEventListener('pagehide', () => void this.flush());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') void this.flush();
    });
  }

  get current(): PlayLog {
    return this.builder.log;
  }

  /** 지금까지 모은 것을 기기에 저장 */
  async flush(): Promise<void> {
    window.clearTimeout(this.timer);
    const log = this.builder.log;
    if (log.events.length === 0) return;
    log.device.voice_ko = deviceVoice.info().name
      ? true
      : deviceVoice.info().supported
        ? false
        : null;
    log.device.fps_avg = this.fpsN > 0 ? Math.round(this.fpsSum / this.fpsN) : null;
    await putLog(log);
  }

  /** 형 메뉴 "기록 지우기": 저장된 기록을 모두 지우고 새로 시작 */
  async reset(): Promise<void> {
    window.clearTimeout(this.timer);
    await clearLogs();
    this.builder = this.fresh();
    this.fpsSum = 0;
    this.fpsN = 0;
  }

  private fresh(): LogBuilder {
    const now = Date.now();
    const rand = Math.random().toString(36).slice(2, 6);
    return new LogBuilder(newSessionId(new Date(now), rand), appVersion, now, {
      screen: [window.screen.width, window.screen.height],
      pixel_ratio: window.devicePixelRatio,
      voice_ko: null,
      fps_avg: null,
    });
  }

  private schedule(): void {
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.flush(), SAVE_DELAY_MS);
  }

  /** 장면 화면이 켜져 있는 동안만 초당 프레임을 잰다 */
  private sampleFps(): void {
    if (!this.game.scene.isActive('scene')) return;
    this.fpsSum += this.game.loop.actualFps;
    this.fpsN += 1;
  }
}

let logger: PlayLogger | undefined;

export function startLogging(game: Phaser.Game): PlayLogger {
  logger ??= new PlayLogger(game);
  return logger;
}

export function playLogger(): PlayLogger | undefined {
  return logger;
}
