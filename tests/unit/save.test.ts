import { describe, expect, it } from 'vitest';
import { migrate, SAVE_VERSION } from '../../src/storage/migrations';
import { normalize } from '../../src/storage/save';

/** 12단계(PR4)가 기기에 남긴 실제 모양 — 설정만 있고 진행은 빈 칸 */
const V1 = {
  save_version: 1,
  app_version: '0.1.0+f835fde',
  updated_at: '2026-12-03T12:00:00+09:00',
  settings: { dev_labels: false, dev_fps: true },
  progress: {},
};
const defaults = { dev_labels: true, dev_fps: false };

describe('저장 버전 변환 (설계안 10절)', () => {
  it('지금 번호는 2', () => {
    expect(SAVE_VERSION).toBe(2);
  });

  it('1 → 2: 진행 칸이 생기고 설정은 그대로', () => {
    const r = migrate(V1);
    expect(r).toMatchObject({ from: 1, changed: true });
    expect(r.data).toMatchObject({
      save_version: 2,
      settings: { dev_labels: false, dev_fps: true },
      progress: { scenes: {}, map_here: {} },
    });
  });

  it('모르는 칸은 지우지 않는다', () => {
    const r = migrate({ ...V1, someday: { album: [1, 2] } });
    expect(r.data?.someday).toEqual({ album: [1, 2] });
  });

  it('저장이 없으면 바꾸지 않고, 이미 2면 그대로, 더 새 번호도 그대로', () => {
    expect(migrate(undefined)).toEqual({ data: null, from: null, changed: false });
    const v2 = { ...V1, save_version: 2, progress: { scenes: {}, map_here: { ch01: 4 } } };
    expect(migrate(v2)).toMatchObject({ from: 2, changed: false, data: v2 });
    expect(migrate({ ...v2, save_version: 3 })).toMatchObject({ from: 3, changed: false });
  });

  it('읽은 진행을 정리: 모양이 틀린 칸은 버리고, 같은 도장은 한 번만', () => {
    const data = normalize(
      {
        save_version: 2,
        settings: { dev_labels: 'yes' },
        progress: {
          scenes: {
            ch01_s2_thorns: { cleared: true, found: ['ans_mole', 'ans_mole', 7] },
            broken: 'x',
          },
          map_here: { ch01: 2, ch02: 'a' },
        },
      },
      defaults,
    );
    expect(data.settings).toEqual(defaults);
    expect(data.progress.scenes).toEqual({
      ch01_s2_thorns: { cleared: true, found: ['ans_mole'] },
    });
    expect(data.progress.map_here).toEqual({ ch01: 2 });
  });
});
