import type { AssetRef } from '../content/bundle';
import type { LineBook } from '../content/lines';
import type { GameConfig } from '../content/schema/config';
import type { LineRow } from '../content/schema/tables';
import { visibleLength } from '../content/schema/tables';
import type { DeviceVoice } from './device-voice';
import { type Outcome, type Priority, type Speaker, VoiceQueue } from './voice-queue';

/** 자막을 띄우는 곳 (장면마다 하나) */
export interface SubtitleSink {
  show(text: string): number;
  hideLater(token: number, afterMs: number): void;
}

/** 대사가 어디서 나왔는지 (플레이 기록용, 12단계) */
export type VoiceSource = 'file' | 'device_voice' | 'subtitle_only';

/**
 * 대사 재생기 (설계안 8절).
 * 대사마다: ① 그 대사 ID의 음성 파일이 있으면 파일 ② 없으면 기기 음성 ③ 그것도 안 되면 자막만.
 * 진짜 음성 파일을 몇 줄만 받아도 그 줄만 파일로 바뀐다.
 */
export class VoicePlayer {
  readonly queue = new VoiceQueue();
  private sink: SubtitleSink | null = null;
  /** 마지막 안내 대사 — 다시 듣기(귀) 버튼이 다시 말함 (그림 3차, 설계안 8절) */
  private guide?: string;
  /** 대사가 시작될 때 알림 (플레이 기록이 받아 적음) */
  /** lagMs: 대사 차례가 와서 시작하라고 한 때부터 실제로 소리(자막)가 나온 때까지 (기록용) */
  onLine: (row: LineRow, source: VoiceSource, lagMs: number) => void = () => {};

  constructor(
    private readonly lines: LineBook,
    private readonly assets: Map<string, AssetRef>,
    private readonly device: DeviceVoice,
    private readonly config: GameConfig,
  ) {}

  attach(sink: SubtitleSink): void {
    this.sink = sink;
  }

  /** 장면을 떠날 때: 말하던 것과 기다리던 것 모두 멈춤 */
  detach(): void {
    this.queue.clear();
    this.sink = null;
    this.guide = undefined;
  }

  /** 다시 듣기가 다시 말할 안내 대사 (나레이션·힌트는 저절로, 미션 질문은 부르는 쪽이 표시) */
  markGuide(ref: string): void {
    this.guide = ref;
  }

  get lastGuide(): string | undefined {
    return this.guide;
  }

  unlock(): void {
    this.device.unlock();
  }

  /** 대사표의 대사를 말한다 (번호 없이 불러도 변형 중 하나를 고름) */
  say(ref: string, priority: Priority): Promise<Outcome> {
    // 나레이션(3)·힌트(4)는 안내 대사 — 다시 듣기 대상. 반응·장난·정답 대사는 아님
    if (priority === 3 || priority === 4) this.guide = ref;
    const row = this.lines.pick(ref, { hasName: false });
    if (!row) return Promise.resolve('dropped');
    return this.queue.request(priority, () =>
      this.speakerFor(row.id, row.text, row.subtitle, row.speed, row.speaker, row),
    );
  }

  /** 대사표 밖의 글 (형 메뉴 "음성 확인"용) */
  sayText(text: string, subtitle: string): Promise<Outcome> {
    return this.queue.request(1, () =>
      this.speakerFor('', text, subtitle, '보통', this.config.voice.default_speaker),
    );
  }

  private speakerFor(
    id: string,
    text: string,
    subtitle: string,
    speed: string,
    who: string,
    row?: LineRow,
  ): Speaker {
    const { subtitle: sub, audio, voice } = this.config;
    const estimate = Math.max(sub.min_show_sec, visibleLength(text) * sub.sec_per_char);
    let token = -1;
    let shownAt = 0;
    const askedAt = performance.now();
    const onStart = (source: VoiceSource) => {
      token = this.sink?.show(subtitle) ?? -1;
      shownAt = performance.now();
      if (row) this.onLine(row, source, Math.round(shownAt - askedAt));
    };
    const onEnd = () => {
      const shown = performance.now() - shownAt;
      const keep = Math.max(sub.min_show_sec * 1000 - shown, 0) + sub.tail_sec * 1000;
      this.sink?.hideLater(token, keep);
    };
    const wrap = (inner: Speaker): Speaker => ({
      run: async () => {
        await inner.run();
        onEnd();
        await sleep(audio.line_gap_sec * 1000);
      },
      stop: () => inner.stop(),
    });

    const file = id ? this.assets.get(id) : undefined;
    if (file?.kind === 'voice')
      return wrap(fileSpeaker(file.url, audio.vo_volume, () => onStart('file')));
    if (this.device.available) {
      const rate = voice.speed[speed] ?? 1;
      const pitch = (voice.speakers[who] ?? voice.speakers[voice.default_speaker])?.pitch ?? 1;
      return wrap(this.device.speaker(text, rate, pitch, estimate, () => onStart('device_voice')));
    }
    return wrap(timerSpeaker(estimate, () => onStart('subtitle_only')));
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/** 음성 파일 재생 */
function fileSpeaker(url: string, volume: number, onStart: () => void): Speaker {
  const audio = new Audio(url);
  audio.volume = volume;
  let finish: () => void = () => {};
  return {
    run: () =>
      new Promise<void>((resolve) => {
        let done = false;
        finish = () => {
          if (done) return;
          done = true;
          resolve();
        };
        audio.onplaying = () => onStart();
        audio.onended = () => finish();
        audio.onerror = () => {
          onStart();
          finish();
        };
        audio.play().catch(() => {
          onStart();
          finish();
        });
      }),
    stop: () => {
      audio.pause();
      finish();
    },
  };
}

/** 소리 없이 자막만: 글자 수만큼 기다린다 */
function timerSpeaker(sec: number, onStart: () => void): Speaker {
  let finish: () => void = () => {};
  return {
    run: () =>
      new Promise<void>((resolve) => {
        onStart();
        const t = setTimeout(() => resolve(), sec * 1000);
        finish = () => {
          clearTimeout(t);
          resolve();
        };
      }),
    stop: () => finish(),
  };
}
