import type { GameEvent } from '../app/events';

/**
 * 플레이 기록 형식 (설계안 10절, 지시서 8번). 브라우저·Phaser 없음 — 시험할 수 있게.
 * - 한 번 켠 것(세션)마다 기록 하나. 장면 시작·끝 시각, 힌트 단계, 모든 입력(무엇을 어디에)
 * - t = 지금 장면이 시작된 뒤 지난 시간(1/1000초). 장면 밖이면 세션 시작부터
 * - 이름·사진·목소리·기기 고유번호는 넣지 않는다
 * - 2판 (PR-A1, 기획안 v0.13): 장면 끝에 solve_sec = "푸는 시간" — 아이가 조작하는 구간
 *   (놀이 단계 step start→done, 미션 mission_start→mission_end)만 더한 시간
 */
export const LOG_VERSION = 2;

export interface LogEvent {
  t: number;
  ev: string;
  at?: string;
  [key: string]: unknown;
}

export interface PlayLog {
  log_version: number;
  session_id: string;
  app_version: string;
  started_at: string;
  device: {
    screen: [number, number];
    pixel_ratio: number;
    voice_ko: boolean | null;
    fps_avg: number | null;
  };
  events: LogEvent[];
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

/** 기기 시간대를 붙인 시각 (예: 2026-12-10T19:02:11+09:00) */
export function isoLocal(d: Date): string {
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  const a = Math.abs(off);
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` +
    `${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`
  );
}

/** 세션 이름: 켠 시각 + 짧은 무작위 글자 (예: 2026-12-10T19-02-11_k3f9) */
export function newSessionId(d: Date, rand: string): string {
  return `${isoLocal(d).slice(0, 19).replaceAll(':', '-')}_${rand}`;
}

/** 내려받을 파일 이름 (예: ftr-log-2026-12-10.json) */
export function logFileName(d: Date): string {
  return `ftr-log-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`;
}

/** 사건을 받아 기록 한 줄로 바꾸며 모은다 */
export class LogBuilder {
  readonly log: PlayLog;
  private sceneStart?: number;
  private hintMax = 0;
  /** 지금 열려 있는 조작 구간 ("step:solve", "mission:m_flowers") → 시작 시각 */
  private readonly open = new Map<string, number>();
  private solveMs = 0;

  constructor(
    sessionId: string,
    appVersion: string,
    private readonly startedAt: number,
    device: PlayLog['device'],
  ) {
    this.log = {
      log_version: LOG_VERSION,
      session_id: sessionId,
      app_version: appVersion,
      started_at: isoLocal(new Date(startedAt)),
      device,
      events: [],
    };
  }

  add(e: GameEvent, now: number): LogEvent {
    if (e.ev === 'scene_start') {
      this.sceneStart = now;
      this.hintMax = 0;
      this.open.clear();
      this.solveMs = 0;
    }
    this.trackSolve(e, now);
    const t = Math.round(now - (this.sceneStart ?? this.startedAt));
    const row: LogEvent = { t, ...e };
    if (e.ev === 'scene_start') row.at = isoLocal(new Date(now));
    if (e.ev === 'hint' && typeof e.stage === 'number')
      this.hintMax = Math.max(this.hintMax, e.stage);
    if (e.ev === 'scene_end') {
      row.at = isoLocal(new Date(now));
      row.dur_sec = Math.round(t / 100) / 10;
      row.solve_sec = Math.round(this.solveMs / 100) / 10;
      row.hint_max = this.hintMax;
      this.sceneStart = undefined;
    }
    this.log.events.push(row);
    return row;
  }

  /** 푸는 시간 구간 열고 닫기. 장면이 끝날 때 열려 있던 구간은 거기서 닫는다 */
  private trackSolve(e: GameEvent, now: number): void {
    const close = (key: string) => {
      const from = this.open.get(key);
      if (from === undefined) return;
      this.solveMs += Math.max(0, now - from);
      this.open.delete(key);
    };
    if (e.ev === 'step') {
      if (e.state === 'start') this.open.set(`step:${e.step}`, now);
      else close(`step:${e.step}`);
    } else if (e.ev === 'mission_start') {
      this.open.set(`mission:${e.id}`, now);
    } else if (e.ev === 'mission_end') {
      close(`mission:${e.id}`);
    } else if (e.ev === 'scene_end') {
      for (const key of [...this.open.keys()]) close(key);
    }
  }
}

/** 형 메뉴 장면별 요약 한 줄 (관찰 양식을 채울 때 참고) */
export interface SummaryRow {
  scene: string;
  at: string;
  dur_sec: number;
  /** 푸는 시간 (옛 기록 1판에는 없음 → 전체 시간) */
  solve_sec: number;
  hint_max: number;
  answer: string;
}

/** 끝까지 한 판들을 최근 것부터 */
export function summarize(logs: PlayLog[]): SummaryRow[] {
  const rows: SummaryRow[] = [];
  for (const log of logs) {
    for (const e of log.events) {
      if (e.ev !== 'scene_end') continue;
      rows.push({
        scene: String(e.scene ?? ''),
        at: String(e.at ?? ''),
        dur_sec: Number(e.dur_sec ?? 0),
        solve_sec: Number(e.solve_sec ?? e.dur_sec ?? 0),
        hint_max: Number(e.hint_max ?? 0),
        answer: String(e.answer ?? '-'),
      });
    }
  }
  return rows.sort((a, b) => (a.at < b.at ? 1 : -1));
}

/** 플레이테스트 통과 기준 중 기록으로 셀 수 있는 두 가지 (기획안 11장) */
export interface PlaytestStats {
  plays: number;
  /** 푸는 시간이 목표의 overRatio배를 넘은 판 (기획안 11장, v0.13) */
  overBudget: number;
  /** 힌트 3단계까지 간 판 */
  hint3: number;
  hint3Share: number;
}

export function playtestStats(
  rows: SummaryRow[],
  budgetSec: (scene: string) => number | undefined,
  overRatio: number,
): PlaytestStats {
  const plays = rows.length;
  const overBudget = rows.filter((r) => {
    const b = budgetSec(r.scene);
    return b !== undefined && r.solve_sec > b * overRatio;
  }).length;
  const hint3 = rows.filter((r) => r.hint_max >= 3).length;
  return { plays, overBudget, hint3, hint3Share: plays ? hint3 / plays : 0 };
}

/** 내려받는 파일 하나 = 모든 판 */
export function exportBundle(logs: PlayLog[], appVersion: string, now: Date) {
  return {
    exported_at: isoLocal(now),
    app_version: appVersion,
    sessions: logs.length,
    logs,
  };
}
