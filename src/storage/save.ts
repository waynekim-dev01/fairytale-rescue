import { appVersion } from '../app/config';
import {
  devState,
  LABEL_MODES,
  type LabelMode,
  SUBTITLE_MODES,
  type SubtitleMode,
} from '../dev/dev-state';
import { emptyProgress, type Progress } from '../logic/progress';
import { getKv, setKv } from './db';
import { isoLocal } from './log-format';
import { migrate, type Raw, SAVE_VERSION } from './migrations';

/**
 * 저장 데이터 (설계안 10절): 형 메뉴 설정 + 진행(깬 장면·찾은 방법 도장·지도의 지금 장소).
 * 기기 안 데이터베이스의 "save" 한 칸에 모두 둔다. 켤 때 옛 버전이면 바꾸고(migrations.ts),
 * 바꾸기 전 옛 데이터는 "save_backup_v번호"로 남긴다.
 */
export interface SaveData {
  save_version: number;
  app_version: string;
  updated_at: string;
  settings: Settings;
  progress: Progress;
  /** 모르는 칸 (나중 버전이 넣은 것)도 지우지 않고 그대로 둔다 */
  [key: string]: unknown;
}

export interface Settings {
  /** 임시 그림 라벨: 장면대로 · 켬 · 끔 (저장 3) */
  dev_label_mode: LabelMode;
  dev_fps: boolean;
  /** 자막: 소리를 못 낼 때만 · 늘 (기획안 v0.19). 칸만 늘어서 저장 버전은 그대로 */
  dev_subtitle_mode: SubtitleMode;
}

const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);

/** 읽은 데이터를 쓸 수 있게: 빠졌거나 모양이 틀린 칸은 기본값, 모르는 칸은 그대로 */
export function normalize(raw: Raw | null, defaults: Settings): SaveData {
  const r = raw ?? {};
  const s = isObj(r.settings) ? r.settings : {};
  const p = isObj(r.progress) ? r.progress : {};
  const scenes: Progress['scenes'] = {};
  if (isObj(p.scenes)) {
    for (const [id, v] of Object.entries(p.scenes)) {
      if (!isObj(v)) continue;
      const found = Array.isArray(v.found)
        ? v.found.filter((x): x is string => typeof x === 'string')
        : [];
      scenes[id] = { cleared: v.cleared === true, found: [...new Set(found)] };
    }
  }
  const mapHere: Progress['map_here'] = {};
  if (isObj(p.map_here)) {
    for (const [ch, n] of Object.entries(p.map_here)) {
      if (typeof n === 'number' && Number.isInteger(n)) mapHere[ch] = n;
    }
  }
  const missions: Progress['missions'] = {};
  if (isObj(p.missions)) {
    for (const [key, n] of Object.entries(p.missions)) {
      if (typeof n === 'number' && Number.isInteger(n) && n >= 0) missions[key] = n;
    }
  }
  const seen = Array.isArray(p.seen)
    ? [...new Set(p.seen.filter((x): x is string => typeof x === 'string'))]
    : [];
  const chapters: Progress['chapters'] = {};
  if (isObj(p.chapters)) {
    for (const [ch, v] of Object.entries(p.chapters)) {
      if (!isObj(v)) continue;
      const dream = Array.isArray(v.dream)
        ? v.dream.filter(
            (x): x is { id: string; x: number; y: number } =>
              isObj(x) &&
              typeof x.id === 'string' &&
              typeof x.x === 'number' &&
              typeof x.y === 'number',
          )
        : [];
      chapters[ch] = { done: v.done === true, dream };
    }
  }
  const mode = s.dev_label_mode;
  return {
    ...r,
    save_version:
      typeof r.save_version === 'number' ? Math.max(r.save_version, SAVE_VERSION) : SAVE_VERSION,
    app_version: typeof r.app_version === 'string' ? r.app_version : appVersion,
    updated_at: typeof r.updated_at === 'string' ? r.updated_at : '',
    settings: {
      dev_label_mode: (LABEL_MODES as readonly unknown[]).includes(mode)
        ? (mode as LabelMode)
        : defaults.dev_label_mode,
      dev_fps: typeof s.dev_fps === 'boolean' ? s.dev_fps : defaults.dev_fps,
      dev_subtitle_mode: (SUBTITLE_MODES as readonly unknown[]).includes(s.dev_subtitle_mode)
        ? (s.dev_subtitle_mode as SubtitleMode)
        : defaults.dev_subtitle_mode,
    },
    progress: { ...p, scenes, map_here: mapHere, missions, seen, chapters },
  };
}

const settingsNow = (): Settings => ({
  dev_label_mode: devState.labelMode,
  dev_fps: devState.fps,
  dev_subtitle_mode: devState.subtitleMode,
});

let current: SaveData = normalize(null, settingsNow());

/** 켤 때 한 번: 읽고, 옛 버전이면 바꾸고(백업 남김), 형 메뉴 설정을 적용한다 */
export async function loadSave(): Promise<void> {
  const raw = await getKv<unknown>('save');
  const r = migrate(raw);
  if (r.changed && r.from !== null) await setKv(`save_backup_v${r.from}`, raw);
  current = normalize(r.data, settingsNow());
  if (r.data) {
    devState.setLabelMode(current.settings.dev_label_mode);
    devState.setFps(current.settings.dev_fps);
    devState.setSubtitleMode(current.settings.dev_subtitle_mode);
  }
  devState.subscribe(() => {
    // 장면마다 바뀌는 이름표 기본값(sceneLabels)은 저장하지 않는다 — 형 메뉴 설정이 바뀔 때만 쓴다
    const next = settingsNow();
    const prev = current.settings;
    if (
      next.dev_label_mode === prev.dev_label_mode &&
      next.dev_fps === prev.dev_fps &&
      next.dev_subtitle_mode === prev.dev_subtitle_mode
    )
      return;
    current.settings = next;
    void writeSave();
  });
  if (r.changed) await writeSave();
}

/** 지금 진행 (고친 뒤에는 writeSave) */
export function progress(): Progress {
  return current.progress;
}

export async function writeSave(): Promise<void> {
  current.app_version = appVersion;
  current.updated_at = isoLocal(new Date());
  await setKv('save', current);
}

/** 형 메뉴 "진행 지우기": 깬 장면·도장·지금 장소·미션 직전 문제·본 이야기를 처음으로 (설정은 그대로) */
export async function resetProgress(): Promise<void> {
  current.progress = emptyProgress();
  await writeSave();
}
