import type { Scene } from '../content/schema/scene';

/**
 * 힌트 시계 (기획안 4장 힌트 3단계, 5장 3분 뒤 좁히기). Phaser 없음 — 시간은 초 단위 숫자로 받는다.
 *
 * - 의미 있는 입력(도구 고르기·쓰기·냄비·그리기·대상 누르기·숨은 도구 줍기)이 없으면 15·30·45초에 1·2·3단계.
 * - 장난 포인트·장식·빈 곳·부기 찌르기는 시계를 되돌리지 않는다.
 * - 연출·대사가 나오는 동안(멈춤)은 세지 않는다.
 * - 보드게임 퍼즐 단계에서 60초가 지나면 힌트 간격이 빨라진다.
 * - 놀이 시간이 3분을 넘으면 한 번 "좁히기"를 알린다.
 * - (v0.15) 0단계 = 8초 조작 힌트: 도구 쓰기 단계에서 아직 가방 도구를 안 집었으면 op_sec에 한 번.
 *   정답 힌트 1·2·3단계는 0단계가 나온 뒤부터 센다. 그 전에 가방을 집으면 0단계는 없다.
 */
export interface HintConfig {
  op_sec: number;
  stage1_sec: number;
  stage2_sec: number;
  stage3_sec: number;
  narrow_after_sec: number;
  board_puzzle_max_sec: number;
  board_puzzle_speedup: number;
}

export type HintEvent = { kind: 'stage'; stage: 0 | 1 | 2 | 3 } | { kind: 'narrow' };

export class HintClock {
  /** 마지막 의미 있는 입력 뒤로 흐른 놀이 시간 */
  private idle = 0;
  /** 이 단계(놀이) 전체 시간 */
  private played = 0;
  private stageShown = 0;
  private narrowed = false;
  private paused = false;
  /** 0단계(조작 힌트)를 아직 기다리나 */
  private opPending: boolean;

  constructor(
    private readonly cfg: HintConfig,
    private readonly boardPuzzle: boolean,
    opHint = false,
  ) {
    this.opPending = opHint;
  }

  /** 가방 도구를 집었다 (탭으로 고르기·끌기) → 0단계는 없다 */
  bagTouched(): void {
    this.opPending = false;
  }

  /** 의미 있는 입력 → 힌트 시계 처음부터 */
  reset(): void {
    this.idle = 0;
    this.stageShown = 0;
  }

  pause(): void {
    this.paused = true;
  }

  resume(): void {
    this.paused = false;
  }

  /** dt초가 흘렀다. 새로 일어난 일을 돌려준다 */
  advance(dt: number): HintEvent[] {
    if (this.paused || dt <= 0) return [];
    this.idle += dt;
    this.played += dt;
    const out: HintEvent[] = [];
    if (this.opPending && this.idle >= this.cfg.op_sec) {
      // 조작 힌트 뒤부터 정답 힌트를 센다 (story-ch01 7절 [추정])
      this.opPending = false;
      this.idle = 0;
      this.stageShown = 0;
      out.push({ kind: 'stage', stage: 0 });
      return out;
    }
    const speed =
      this.boardPuzzle && this.played > this.cfg.board_puzzle_max_sec
        ? this.cfg.board_puzzle_speedup
        : 1;
    const marks = [this.cfg.stage1_sec, this.cfg.stage2_sec, this.cfg.stage3_sec].map(
      (s) => s * speed,
    );
    while (
      this.stageShown < 3 &&
      this.idle >= (marks[this.stageShown] ?? Number.POSITIVE_INFINITY)
    ) {
      this.stageShown += 1;
      out.push({ kind: 'stage', stage: this.stageShown as 1 | 2 | 3 });
    }
    if (!this.narrowed && this.played >= this.cfg.narrow_after_sec) {
      this.narrowed = true;
      out.push({ kind: 'narrow' });
    }
    return out;
  }
}

/**
 * 장난 포인트 횟수 (기획안 5장): 같은 장난은 3번까지 크게, 넘으면 짧게 + 부기가 문제 쪽을 가리킴(한 번).
 */
export class PrankCounter {
  private readonly counts = new Map<string, number>();
  private nudged = false;

  constructor(private readonly limit: number) {}

  tap(id: string): { full: boolean; nudge: boolean } {
    const n = (this.counts.get(id) ?? 0) + 1;
    this.counts.set(id, n);
    const full = n <= this.limit;
    const nudge = !full && !this.nudged;
    if (nudge) this.nudged = true;
    return { full, nudge };
  }
}

/**
 * 3분 뒤 좁히기 (기획안 5장 "부기가 같이 해볼까? 하고 도구를 2개로 좁혀줌"): 남길 도구.
 * 힌트 3단계에서 반짝이는 정답 도구를 먼저, 다음은 가방 안의 다른 정답 도구, 없으면 가방 순서대로.
 */
export function narrowTools(
  scene: Pick<Scene, 'answers'>,
  inBag: readonly string[],
  glow: string | undefined,
  n: number,
): string[] {
  const solving = new Set(
    scene.answers
      .filter((a) => a.kind === 'correct' || a.kind === 'hidden')
      .map((a) => a.tool)
      .filter((t): t is string => !!t && t !== 'hand'),
  );
  const order = [
    ...(glow && inBag.includes(glow) ? [glow] : []),
    ...inBag.filter((t) => solving.has(t)),
    ...inBag,
  ];
  return [...new Set(order)].slice(0, n);
}
