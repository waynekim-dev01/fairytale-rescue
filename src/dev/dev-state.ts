import { config } from '../app/config';

/**
 * 형 메뉴(개발용) 설정. 기기에 저장된다 (storage/settings.ts).
 * - labels: 임시 그림 라벨 보이기 (처음 상태는 config, 형 결정 ③: 켬)
 * - fps: 장면 화면 왼쪽 위에 초당 프레임 보이기
 */
type Listener = () => void;
const listeners = new Set<Listener>();

export const devState = {
  labels: config.dev.labels_default,
  /** 초당 프레임 보이기 (설계안 9절 성능 확인) */
  fps: false,
  setLabels(on: boolean): void {
    devState.labels = on;
    for (const l of listeners) l();
  },
  setFps(on: boolean): void {
    devState.fps = on;
    for (const l of listeners) l();
  },
  /** 바뀔 때 알림 받기. 돌려준 함수를 부르면 그만 받는다. */
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
