import { config } from '../app/config';

/**
 * 형 메뉴(개발용) 설정. 지금은 켠 동안만 기억한다 (12단계에서 기기 저장).
 * - labels: 임시 그림 라벨 보이기 (처음 상태는 config, 형 결정 ③: 켬)
 */
type Listener = () => void;
const listeners = new Set<Listener>();

export const devState = {
  labels: config.dev.labels_default,
  setLabels(on: boolean): void {
    devState.labels = on;
    for (const l of listeners) l();
  },
  /** 바뀔 때 알림 받기. 돌려준 함수를 부르면 그만 받는다. */
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
