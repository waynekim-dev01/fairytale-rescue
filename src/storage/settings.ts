import { appVersion } from '../app/config';
import { devState } from '../dev/dev-state';
import { getKv, setKv } from './db';
import { isoLocal } from './log-format';

/**
 * 저장 데이터 (설계안 10절). 프로토타입은 형 메뉴 설정만 저장한다. 진행·앨범은 "만들지 않는 것".
 * save_version은 저장 모양이 바뀔 때마다 1씩 올린다 — 옮기는 방법(migrations)은 진행 저장이 생길 때 만든다(형 결정).
 */
export const SAVE_VERSION = 1;

export interface SaveData {
  save_version: number;
  app_version: string;
  updated_at: string;
  settings: { dev_labels: boolean; dev_fps: boolean };
  progress: Record<string, never>;
}

/** 켤 때: 저장된 형 메뉴 설정을 불러오고, 바뀔 때마다 저장한다 */
export async function loadSettings(): Promise<void> {
  const saved = await getKv<SaveData>('save');
  if (saved?.settings) {
    devState.setLabels(saved.settings.dev_labels);
    devState.setFps(saved.settings.dev_fps);
  }
  devState.subscribe(() => void saveSettings());
}

async function saveSettings(): Promise<void> {
  const data: SaveData = {
    save_version: SAVE_VERSION,
    app_version: appVersion,
    updated_at: isoLocal(new Date()),
    settings: { dev_labels: devState.labels, dev_fps: devState.fps },
    progress: {},
  };
  await setKv('save', data);
}
