import { describe, expect, it } from 'vitest';
import {
  exportBundle,
  isoLocal,
  LogBuilder,
  logFileName,
  newSessionId,
  playtestStats,
  summarize,
} from '../../src/storage/log-format';

const device = {
  screen: [1280, 800] as [number, number],
  pixel_ratio: 2,
  voice_ko: null,
  fps_avg: null,
};

describe('플레이 기록 형식 (지시서 8번, 설계안 10절)', () => {
  it('t는 장면 시작부터, 장면 끝에는 걸린 시간과 최대 힌트 단계', () => {
    const b = new LogBuilder('s1', '0.1.0+abc', 1_000, device);
    b.add({ ev: 'tap', x: 1, y: 2, hit: null, tool: null }, 1_500);
    b.add({ ev: 'scene_start', scene: 'ch01_s2_thorns', replay: false }, 10_000);
    b.add({ ev: 'hint', stage: 1 }, 25_000);
    b.add({ ev: 'hint', stage: 2 }, 40_000);
    b.add({ ev: 'hint', stage: 'narrow' }, 41_000);
    b.add(
      { ev: 'attempt', tool: 'carrot', target: 'mole_hole', result: 'correct', answer: 'ans_mole' },
      52_000,
    );
    const end = b.add({ ev: 'scene_end', scene: 'ch01_s2_thorns', answer: 'ans_mole' }, 70_500);
    const [first, start] = b.log.events;
    expect(first?.t).toBe(500);
    expect(start?.t).toBe(0);
    expect(start?.at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/);
    expect(end.t).toBe(60_500);
    expect(end.dur_sec).toBe(60.5);
    expect(end.hint_max).toBe(2);
  });

  it('다음 장면은 힌트 단계를 새로 센다', () => {
    const b = new LogBuilder('s1', 'v', 0, device);
    b.add({ ev: 'scene_start', scene: 'a', replay: false }, 0);
    b.add({ ev: 'hint', stage: 3 }, 45_000);
    b.add({ ev: 'scene_end', scene: 'a' }, 50_000);
    b.add({ ev: 'scene_start', scene: 'b', replay: false }, 60_000);
    const end = b.add({ ev: 'scene_end', scene: 'b' }, 70_000);
    expect(end.hint_max).toBe(0);
  });

  it('장면별 요약은 최근 것부터', () => {
    const b = new LogBuilder('s1', 'v', 0, device);
    b.add({ ev: 'scene_start', scene: 'a', replay: false }, Date.UTC(2026, 11, 10, 10));
    b.add({ ev: 'scene_end', scene: 'a', answer: 'x' }, Date.UTC(2026, 11, 10, 10, 2));
    b.add({ ev: 'scene_start', scene: 'b', replay: false }, Date.UTC(2026, 11, 10, 11));
    b.add({ ev: 'scene_end', scene: 'b' }, Date.UTC(2026, 11, 10, 11, 3));
    const rows = summarize([b.log]);
    expect(rows.map((r) => r.scene)).toEqual(['b', 'a']);
    expect(rows[1]).toMatchObject({ dur_sec: 120, answer: 'x' });
    expect(rows[0]?.answer).toBe('-');
  });

  it('이름 붙이기: 세션·파일 이름, 내려받기 묶음', () => {
    const d = new Date(2026, 11, 10, 19, 2, 11);
    expect(newSessionId(d, 'k3f9')).toBe('2026-12-10T19-02-11_k3f9');
    expect(logFileName(d)).toBe('ftr-log-2026-12-10.json');
    expect(isoLocal(d).slice(0, 19)).toBe('2026-12-10T19:02:11');
    expect(exportBundle([], '0.1.0+abc', d)).toMatchObject({
      sessions: 0,
      app_version: '0.1.0+abc',
    });
  });
});

describe('플레이테스트 통과 기준 세기 (기획안 11장)', () => {
  it('목표 1.5배 넘은 판, 힌트 3단계까지 간 판', () => {
    const row = (scene: string, dur: number, hint: number) => ({
      scene,
      at: '',
      dur_sec: dur,
      hint_max: hint,
      answer: '-',
    });
    const budgets: Record<string, number> = { a: 150, b: 120 };
    const s = playtestStats(
      [row('a', 100, 0), row('a', 240, 3), row('b', 170, 2), row('b', 190, 3)],
      (id) => budgets[id],
      1.5,
    );
    expect(s).toEqual({ plays: 4, overBudget: 2, hint3: 2, hint3Share: 0.5 });
  });
});
