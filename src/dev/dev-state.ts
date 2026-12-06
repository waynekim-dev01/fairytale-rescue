import { config } from '../app/config';

/**
 * 형 메뉴(개발용) 설정. 기기에 저장된다 (storage/save.ts).
 * - 라벨(임시 그림 이름표) 3단: 장면대로(장면 JSON `labels`) · 켜짐 · 꺼짐 (형 결정 2026-12-04)
 * - fps: 장면 화면 왼쪽 위에 초당 프레임 보이기
 * - 자막: 소리를 못 낼 때만(기본) · 늘 (기획안 v0.19 — 형이 대사를 확인할 때 "늘")
 */
type Listener = () => void;
const listeners = new Set<Listener>();

export const LABEL_MODES = ['scene', 'on', 'off'] as const;
export type LabelMode = (typeof LABEL_MODES)[number];

/** 자막을 언제 띄우나 (기획안 v0.19): 소리를 못 낼 때만 · 늘 */
export const SUBTITLE_MODES = ['fallback_only', 'always'] as const;
export type SubtitleMode = (typeof SUBTITLE_MODES)[number];
export const SUBTITLE_MODE_NAMES: Record<SubtitleMode, string> = {
  fallback_only: '소리 없을 때만',
  always: '늘',
};

/** 형 메뉴 버튼 글자 */
export const LABEL_MODE_NAMES: Record<LabelMode, string> = {
  scene: '장면대로',
  on: '켜짐',
  off: '꺼짐',
};

const notify = () => {
  for (const l of listeners) l();
};

export const devState = {
  labelMode: config.dev.label_mode_default as LabelMode,
  /** 지금 장면의 이름표 기본값 (장면 JSON `labels`) */
  sceneLabels: false,
  /** 초당 프레임 보이기 (설계안 9절 성능 확인) */
  fps: false,
  /** 자막을 언제 띄우나 (기획안 v0.19) */
  subtitleMode: config.subtitle.mode as SubtitleMode,
  /** 지금 이름표가 보여야 하나 */
  get labels(): boolean {
    return devState.labelMode === 'on' || (devState.labelMode === 'scene' && devState.sceneLabels);
  },
  setLabelMode(mode: LabelMode): void {
    devState.labelMode = mode;
    notify();
  },
  /** 형 메뉴 라벨 버튼: 장면대로 → 켜짐 → 꺼짐 → 장면대로 */
  nextLabelMode(): void {
    const i = LABEL_MODES.indexOf(devState.labelMode);
    devState.setLabelMode(LABEL_MODES[(i + 1) % LABEL_MODES.length] ?? 'scene');
  },
  /** 장면을 열 때: 그 장면의 이름표 기본값 */
  setSceneLabels(on: boolean): void {
    devState.sceneLabels = on;
    notify();
  },
  setFps(on: boolean): void {
    devState.fps = on;
    notify();
  },
  setSubtitleMode(mode: SubtitleMode): void {
    devState.subtitleMode = mode;
    notify();
  },
  /** 바뀔 때 알림 받기. 돌려준 함수를 부르면 그만 받는다. */
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
