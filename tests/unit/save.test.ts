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
const defaults = {
  dev_label_mode: 'scene' as const,
  dev_fps: false,
  dev_subtitle_mode: 'fallback_only' as const,
};

describe('저장 버전 변환 (설계안 10절)', () => {
  it('지금 번호는 5', () => {
    expect(SAVE_VERSION).toBe(5);
  });

  it('1 → 2 → 3: 진행 칸이 생기고, 라벨 끔은 3단의 "끔"으로', () => {
    const r = migrate(V1);
    expect(r).toMatchObject({ from: 1, changed: true });
    expect(r.data).toMatchObject({
      save_version: 5,
      settings: { dev_label_mode: 'off', dev_fps: true },
      progress: { scenes: {}, map_here: {}, missions: {}, seen: [], chapters: {} },
    });
    expect(r.data?.settings).not.toHaveProperty('dev_labels');
  });

  it('2 → 3: 라벨 켬은 "장면대로", 진행은 그대로 + 미션 칸', () => {
    const v2 = {
      save_version: 2,
      settings: { dev_labels: true, dev_fps: false },
      progress: {
        scenes: { ch01_s2_thorns: { cleared: true, found: ['ans_mole'] } },
        map_here: { ch01: 2 },
      },
    };
    const r = migrate(v2);
    expect(r).toMatchObject({ from: 2, changed: true });
    expect(r.data).toMatchObject({
      save_version: 5,
      settings: { dev_label_mode: 'scene', dev_fps: false },
      progress: { ...v2.progress, missions: {}, seen: [], chapters: {} },
    });
  });

  it('모르는 칸은 지우지 않는다', () => {
    const r = migrate({ ...V1, someday: { album: [1, 2] } });
    expect(r.data?.someday).toEqual({ album: [1, 2] });
  });

  it('3 → 4: 본 이야기 칸 (프롤로그는 처음 한 번만)', () => {
    const v3 = {
      ...V1,
      save_version: 3,
      settings: { dev_label_mode: 'on', dev_fps: true },
      progress: { scenes: {}, map_here: { ch01: 4 }, missions: { 'a/b': 1 } },
    };
    const r = migrate(v3);
    expect(r).toMatchObject({ from: 3, changed: true });
    expect(r.data).toMatchObject({
      save_version: 5,
      progress: { ...v3.progress, seen: [] },
    });
  });

  it('4 → 5: 챕터 결말 칸 (v0.18 1-5 결말 그림·챕터 도장)', () => {
    const v4 = {
      ...V1,
      save_version: 4,
      settings: { dev_label_mode: 'on', dev_fps: true },
      progress: { scenes: {}, map_here: { ch01: 4 }, missions: {}, seen: ['map:ch01'] },
    };
    const r = migrate(v4);
    expect(r).toMatchObject({ from: 4, changed: true });
    expect(r.data).toMatchObject({ save_version: 5, progress: { ...v4.progress, chapters: {} } });
  });

  it('저장이 없으면 바꾸지 않고, 이미 5면 그대로, 더 새 번호도 그대로', () => {
    expect(migrate(undefined)).toEqual({ data: null, from: null, changed: false });
    const v5 = {
      ...V1,
      save_version: 5,
      settings: { dev_label_mode: 'on', dev_fps: true },
      progress: {
        scenes: {},
        map_here: { ch01: 4 },
        missions: {},
        seen: ['ch01_s0_prologue'],
        chapters: { ch01: { done: true, dream: [] } },
      },
    };
    expect(migrate(v5)).toMatchObject({ from: 5, changed: false, data: v5 });
    expect(migrate({ ...v5, save_version: 6 })).toMatchObject({ from: 6, changed: false });
  });

  it('자막 설정(v0.19): 저장된 "늘"은 그대로, 없거나 모르는 값이면 기본(소리 없을 때만)', () => {
    const keep = normalize(
      { save_version: 5, settings: { dev_subtitle_mode: 'always' } },
      defaults,
    );
    expect(keep.settings.dev_subtitle_mode).toBe('always');
    expect(keep.save_version).toBe(5);
    const odd = normalize({ save_version: 5, settings: { dev_subtitle_mode: 'loud' } }, defaults);
    expect(odd.settings.dev_subtitle_mode).toBe('fallback_only');
    expect(normalize({ save_version: 5 }, defaults).settings.dev_subtitle_mode).toBe(
      'fallback_only',
    );
  });

  it('읽은 진행을 정리: 모양이 틀린 칸은 버리고, 같은 도장은 한 번만', () => {
    const data = normalize(
      {
        save_version: 4,
        settings: { dev_label_mode: 'yes' },
        progress: {
          scenes: {
            ch01_s2_thorns: { cleared: true, found: ['ans_mole', 'ans_mole', 7] },
            broken: 'x',
          },
          map_here: { ch01: 2, ch02: 'a' },
          missions: { 'ch01_s2_thorns/m_flowers': 2, bad: -1, worse: 'x' },
          seen: ['ch01_s0_prologue', 'ch01_s0_prologue', 3],
        },
      },
      defaults,
    );
    expect(data.settings).toEqual(defaults);
    expect(data.progress.scenes).toEqual({
      ch01_s2_thorns: { cleared: true, found: ['ans_mole'] },
    });
    expect(data.progress.map_here).toEqual({ ch01: 2 });
    expect(data.progress.missions).toEqual({ 'ch01_s2_thorns/m_flowers': 2 });
    expect(data.progress.seen).toEqual(['ch01_s0_prologue']);
  });
});
