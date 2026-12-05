/**
 * 기울이기 계산 (기획안 v0.18 1-3 tilt_roll, 설계안 5-3절 ④). Phaser 없음 — 단위 시험용.
 *
 * - 화면 좌우 기울기: 기기 센서(DeviceOrientation)의 beta·gamma 중 화면 방향에 맞는 것
 *   (0°면 gamma, 90°면 beta, 180°면 −gamma, 270°면 −beta) [추정 — 태블릿에서 방향·부호 확인필요]
 * - 처음 받은 값을 0으로 (아이가 들고 있는 자세 기준)
 * - 안 움직이는 각(dead) 안이면 0, 가장 빠른 각(max)에서 가장 빠름
 */
export interface TiltConfig {
  dead_deg: number;
  max_deg: number;
  px_per_sec: number;
  strong_deg: number;
}

/** 화면 기준 좌우 기울기 (오른쪽으로 기울이면 +) */
export function screenTilt(beta: number, gamma: number, angle: number): number {
  const a = (((Math.round(angle / 90) * 90) % 360) + 360) % 360;
  if (a === 90) return beta;
  if (a === 180) return -gamma;
  if (a === 270) return -beta;
  return gamma;
}

/** 기울기(°) → 굴러가는 빠르기 (초당 px, 오른쪽 +) */
export function rollSpeed(tilt: number, c: TiltConfig): number {
  const mag = Math.abs(tilt);
  if (mag <= c.dead_deg) return 0;
  const k = Math.min(1, (mag - c.dead_deg) / Math.max(1e-6, c.max_deg - c.dead_deg));
  return Math.sign(tilt) * k * c.px_per_sec;
}

/**
 * 너무 세게 기울였나 — 한 번 나오면 기울기가 안 움직이는 각 안으로 돌아올 때까지 다시 안 나온다
 */
export class StrongLatch {
  private latched = false;

  constructor(private readonly c: TiltConfig) {}

  /** 지금 기울기로 "너무 셈"이 새로 시작됐으면 true */
  check(tilt: number): boolean {
    const mag = Math.abs(tilt);
    if (mag <= this.c.dead_deg) this.latched = false;
    if (mag >= this.c.strong_deg && !this.latched) {
      this.latched = true;
      return true;
    }
    return false;
  }
}

/** 굴러가는 공이 목표 상자에 닿았나: 공 가운데가 목표 상자(공 반지름만큼 넓힘) 안 */
export function reachedGoal(ballX: number, ballW: number, goalX: number, goalW: number): boolean {
  return Math.abs(ballX - goalX) <= goalW / 2 + ballW / 4;
}
