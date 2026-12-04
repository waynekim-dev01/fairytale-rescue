/**
 * 놀이 단계 지켜보기 (기획안 v0.15, 설계안 5-2절 ③⑥). Phaser 없음 — 시간은 초 단위 숫자로 받는다.
 *
 * 시간이나 아이의 시도에 따라 "처음 한 번" 일이 생길 때를 알려 준다:
 * - combine_demo: 합치기 시범 — 정한 도구들(가위·장갑)을 다 한 번씩 써 봤거나, 놀이 시간이 지남
 * - draw_demo: 그리기 시범 — 엉뚱한 반응(엉뚱한 답 + 도구 공통 반응)을 정한 횟수만큼 봤거나, 놀이 시간이 지남
 * - idle_clue: 단서 — 의미 있는 입력 없이 정한 시간 (가만히 있을 때마다 한 번)
 * 연출 중에는 세지 않는다 (부르는 쪽이 advance를 안 부름).
 */
export interface WatchConfig {
  combineAfterSec: number;
  drawAfterSec: number;
  drawAfterSilly: number;
  idleClueSec: number;
}

export interface WatchSpec {
  /** 합치기 시범 (이미 봤으면 빼고 넘김) */
  combine?: { afterUsed: readonly string[] };
  /** 그리기 시범 (이미 봤으면 false) */
  draw?: boolean;
  /** 가만히 있으면 단서 */
  idleClue?: boolean;
}

export type WatchEvent = 'combine_demo' | 'draw_demo' | 'idle_clue';

export class StepWatch {
  private played = 0;
  private idle = 0;
  private silly = 0;
  private readonly used = new Set<string>();
  private readonly done = new Set<WatchEvent>();
  private idleFired = false;

  constructor(
    private readonly cfg: WatchConfig,
    private readonly spec: WatchSpec,
  ) {}

  /** 의미 있는 입력 → 가만히 시계 처음부터 */
  meaningful(): void {
    this.idle = 0;
    this.idleFired = false;
  }

  /** 아이가 도구를 대상에 썼다 (결과 상관없이) */
  toolUsed(tool: string): void {
    this.used.add(tool);
  }

  /** 엉뚱한 반응을 봤다 (엉뚱한 답 또는 도구 공통 반응) */
  sillySeen(): void {
    this.silly += 1;
  }

  /** 이 일은 이제 안 해도 됨 (예: 아이가 스스로 합쳤음) */
  skip(e: WatchEvent): void {
    this.done.add(e);
  }

  /** 시범·단서를 보여 준 뒤 — 가만히 시계 처음부터 (바로 이어 힌트·단서가 겹치지 않게) */
  shown(e: WatchEvent): void {
    if (e !== 'idle_clue') this.done.add(e);
    this.meaningful();
    if (e === 'idle_clue') this.idleFired = true;
  }

  /** dt초가 흘렀다. 지금 할 일 하나 (없으면 null) — 시범이 먼저, 단서는 그다음 */
  advance(dt: number): WatchEvent | null {
    if (dt > 0) {
      this.played += dt;
      this.idle += dt;
    }
    const c = this.spec.combine;
    if (
      c &&
      !this.done.has('combine_demo') &&
      (c.afterUsed.every((t) => this.used.has(t)) || this.played >= this.cfg.combineAfterSec)
    )
      return 'combine_demo';
    if (
      this.spec.draw &&
      !this.done.has('draw_demo') &&
      (this.silly >= this.cfg.drawAfterSilly || this.played >= this.cfg.drawAfterSec)
    )
      return 'draw_demo';
    if (this.spec.idleClue && !this.idleFired && this.idle >= this.cfg.idleClueSec)
      return 'idle_clue';
    return null;
  }
}
