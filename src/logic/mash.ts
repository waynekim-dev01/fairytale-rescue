/**
 * 연타 게이지 (기획안 4장 tap_mash: 초당 3번 넘게 두드리면 차오름, 5초에 70%). Phaser 없음.
 * 시간은 초 단위 숫자로 받는다 (시험에서 시계를 마음대로 돌릴 수 있게).
 * 못 채워도 실패가 아니다 — 시간이 끝나면 부기가 같이 두드려 채워 준다(화면 쪽에서).
 */
export interface MashConfig {
  min_rate_per_sec: number;
  window_sec: number;
  success_fill: number;
  fill_per_sec: number;
}

export class MashGauge {
  fill = 0;
  private taps: number[] = [];
  private last: number;
  readonly endsAt: number;

  constructor(
    private readonly cfg: MashConfig,
    readonly startedAt: number,
  ) {
    this.last = startedAt;
    this.endsAt = startedAt + cfg.window_sec;
  }

  tap(at: number): void {
    this.update(at);
    this.taps.push(at);
  }

  /** 최근 1초 동안 두드린 수 */
  rate(at: number): number {
    this.taps = this.taps.filter((t) => at - t <= 1);
    return this.taps.length;
  }

  /** 시간이 흐른 만큼 게이지를 채운다 (빠르게 두드리는 동안만) */
  update(at: number): number {
    const dt = Math.max(0, Math.min(at, this.endsAt) - this.last);
    if (dt > 0 && this.rate(at) >= this.cfg.min_rate_per_sec) {
      this.fill = Math.min(1, this.fill + dt * this.cfg.fill_per_sec);
    }
    this.last = Math.max(this.last, Math.min(at, this.endsAt));
    return this.fill;
  }

  succeeded(): boolean {
    return this.fill >= this.cfg.success_fill;
  }

  timeUp(at: number): boolean {
    return at >= this.endsAt;
  }
}
