/**
 * 저장 데이터 버전 변환 (설계안 10절, 형 결정 "진행 저장이 생길 때 만든다" → PR5).
 * - save_version은 저장 모양이 바뀔 때마다 1씩 오른다. 앱을 켤 때 저장된 번호에서 지금 번호까지 차례로 바꾼다.
 * - 모르는 칸은 지우지 않는다. 바꾸기 전 옛 데이터는 부르는 쪽(save.ts)이 백업으로 남긴다.
 * - 지금 앱보다 새 번호의 저장은 바꾸지 않는다 (나중 버전이 저장한 것 — 아는 칸만 읽음).
 * 변환마다 옛 데이터 예시로 시험한다 (tests/unit/save.test.ts).
 */
export const SAVE_VERSION = 5;

export type Raw = Record<string, unknown>;

const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);

/** n → n+1 변환 */
export const MIGRATIONS: Record<number, (d: Raw) => Raw> = {
  // 1 → 2 (PR5): 진행이 생김. progress {} → { scenes: {}, map_here: {} }
  1: (d) => ({
    ...d,
    save_version: 2,
    progress: { scenes: {}, map_here: {}, ...(isObj(d.progress) ? d.progress : {}) },
  }),
  // 2 → 3 (PR-A1, 형 결정 2026-12-04): 라벨 켬·끔 → 3단(장면대로·켬·끔; 옛 켬 → 장면대로, 옛 끔 → 끔),
  // 미션마다 바로 전에 낸 문제 번호 칸 progress.missions
  2: (d) => {
    const s = isObj(d.settings) ? { ...d.settings } : {};
    if ('dev_labels' in s) {
      s.dev_label_mode = s.dev_labels === false ? 'off' : 'scene';
      delete s.dev_labels;
    }
    const p = isObj(d.progress) ? d.progress : {};
    return {
      ...d,
      save_version: 3,
      settings: s,
      progress: { ...p, missions: isObj(p.missions) ? p.missions : {} },
    };
  },
  // 3 → 4 (PR-A2): 한 번 본 이야기·화면 progress.seen (프롤로그는 처음 한 번만, 지도 첫 대사)
  3: (d) => {
    const p = isObj(d.progress) ? d.progress : {};
    return {
      ...d,
      save_version: 4,
      progress: { ...p, seen: Array.isArray(p.seen) ? p.seen : [] },
    };
  },
  // 4 → 5 (v0.18): 챕터 결말 progress.chapters — 결말 장면을 끝냈나, 붙인 꿈 스티커와 자리
  4: (d) => {
    const p = isObj(d.progress) ? d.progress : {};
    return {
      ...d,
      save_version: 5,
      progress: { ...p, chapters: isObj(p.chapters) ? p.chapters : {} },
    };
  },
};

export interface MigrateResult {
  data: Raw | null;
  /** 저장돼 있던 번호 (저장이 없으면 null) */
  from: number | null;
  /** 실제로 바꿨나 */
  changed: boolean;
}

export function migrate(raw: unknown): MigrateResult {
  if (!isObj(raw)) return { data: null, from: null, changed: false };
  const from = Number.isInteger(raw.save_version) ? Number(raw.save_version) : 1;
  let data: Raw = { ...raw };
  let v = from;
  while (v < SAVE_VERSION) {
    const step = MIGRATIONS[v];
    if (!step) break;
    data = step(data);
    v += 1;
  }
  return { data, from, changed: v !== from };
}
