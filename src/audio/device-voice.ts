import type { Speaker } from './voice-queue';

/**
 * 기기 내장 음성합성 (Web Speech API) — 임시 음성 (설계안 8절).
 * 진짜 음성 파일이 생기면 그 대사만 파일로 바뀌고, 여기는 파일이 없는 대사만 읽는다.
 * [확인필요] 갤럭시탭 크롬에서 한국어 목소리가 있는지, 비행기 모드에서도 되는지 → 형 메뉴 "음성 확인".
 */
export interface VoiceInfo {
  supported: boolean;
  total: number;
  name?: string;
  lang?: string;
  /** 기기 안에서 만드는 목소리인지 (false면 인터넷이 필요할 수 있음) */
  local?: boolean;
}

/** 음성합성이 이상하게 읽는 글자 다듬기 (물결표를 "물결"로 읽는 등) */
export function speakableText(text: string): string {
  return text.replace(/[~～]/g, '').replace(/…/g, ', ').replace(/\s+/g, ' ').trim();
}

export class DeviceVoice {
  private voice: SpeechSynthesisVoice | null = null;
  private readonly synth: SpeechSynthesis | null;

  constructor(private readonly lang: string) {
    this.synth =
      typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
    this.pickVoice();
    this.synth?.addEventListener?.('voiceschanged', () => this.pickVoice());
  }

  /** 한국어 목소리 중 기기 안 목소리를 먼저 고른다 */
  private pickVoice(): void {
    if (!this.synth) return;
    const prefix = this.lang.slice(0, 2).toLowerCase();
    const ko = this.synth.getVoices().filter((v) => v.lang.toLowerCase().startsWith(prefix));
    this.voice = ko.find((v) => v.localService) ?? ko[0] ?? null;
  }

  get available(): boolean {
    return Boolean(this.synth && this.voice);
  }

  info(): VoiceInfo {
    this.pickVoice();
    return {
      supported: Boolean(this.synth),
      total: this.synth?.getVoices().length ?? 0,
      name: this.voice?.name,
      lang: this.voice?.lang,
      local: this.voice?.localService,
    };
  }

  /** 모바일 크롬은 사람이 화면을 한 번 눌러야 소리를 낸다 → 첫 탭에서 부른다 */
  unlock(): void {
    if (!this.synth) return;
    try {
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      this.synth.speak(u);
    } catch {
      // 무시
    }
  }

  /**
   * 말하기 준비. run()이 끝나면 다 말한 것.
   * - 기기 음성이 "끝" 신호를 안 주는 경우가 있어서, 어림 시간 + 여유가 지나면 끝난 것으로 본다.
   * - onStart(heard): 진짜 말하기 시작 신호면 true. startWaitSec 안에 신호가 없거나 오류가 나면 false
   *   (소리를 못 낸 것 → 부르는 쪽이 자막을 띄움, 기획안 v0.19). 오류면 글자 수만큼 기다렸다 끝
   */
  speaker(
    text: string,
    rate: number,
    pitch: number,
    estimateSec: number,
    startWaitSec: number,
    onStart: (heard: boolean) => void,
  ): Speaker {
    let finish: () => void = () => {};
    let timer: ReturnType<typeof setTimeout> | undefined;
    return {
      run: () =>
        new Promise<void>((resolve) => {
          let done = false;
          finish = () => {
            if (done) return;
            done = true;
            if (timer) clearTimeout(timer);
            resolve();
          };
          const synth = this.synth;
          if (!synth || !this.voice) {
            onStart(false);
            timer = setTimeout(() => finish(), estimateSec * 1000);
            return;
          }
          const u = new SpeechSynthesisUtterance(speakableText(text));
          u.voice = this.voice;
          u.lang = this.voice.lang;
          u.rate = rate;
          u.pitch = pitch;
          let started = false;
          u.onstart = () => {
            started = true;
            onStart(true);
          };
          u.onend = () => finish();
          u.onerror = () => {
            if (started) return finish();
            // 말을 못 했으면 자막으로 글자 수만큼
            onStart(false);
            if (timer) clearTimeout(timer);
            timer = setTimeout(() => finish(), estimateSec * 1000);
          };
          synth.cancel();
          synth.speak(u);
          // 시작 신호가 늦으면 소리를 못 낸 것으로 보고 자막을 띄운다 (말은 그대로 기다림)
          setTimeout(() => {
            if (!started && !done) onStart(false);
          }, startWaitSec * 1000);
          timer = setTimeout(() => finish(), (estimateSec * 2 + 3) * 1000);
        }),
      stop: () => {
        this.synth?.cancel();
        finish();
      },
    };
  }
}
