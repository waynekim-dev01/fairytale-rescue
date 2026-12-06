import { describe, expect, it } from 'vitest';
import { reachedGoal, rollSpeed, StrongLatch, screenTilt } from '../../src/logic/tilt';

const c = { dead_deg: 5, max_deg: 25, px_per_sec: 900, strong_deg: 40 };

describe('기울여 굴리기 계산 (기획안 v0.18 1-3)', () => {
  it('화면 방향에 맞춰 좌우 기울기를 고른다 (0°=gamma, 90°=beta, 180°=−gamma, 270°=−beta)', () => {
    expect(screenTilt(10, 20, 0)).toBe(20);
    expect(screenTilt(10, 20, 90)).toBe(10);
    expect(screenTilt(10, 20, 180)).toBe(-20);
    expect(screenTilt(10, 20, 270)).toBe(-10);
    expect(screenTilt(10, 20, -90)).toBe(-10);
  });

  it('안 움직이는 각 안이면 0, 가장 빠른 각부터 최고 빠르기, 방향은 부호', () => {
    expect(rollSpeed(4, c)).toBe(0);
    expect(rollSpeed(-5, c)).toBe(0);
    expect(rollSpeed(15, c)).toBeCloseTo(450);
    expect(rollSpeed(-25, c)).toBe(-900);
    expect(rollSpeed(60, c)).toBe(900);
  });

  it('너무 세게는 한 번만 — 기울기가 돌아와야 다시', () => {
    const l = new StrongLatch(c);
    expect(l.check(30)).toBe(false);
    expect(l.check(45)).toBe(true);
    expect(l.check(50)).toBe(false);
    expect(l.check(20)).toBe(false);
    expect(l.check(45)).toBe(false); // 아직 안 돌아옴
    expect(l.check(2)).toBe(false);
    expect(l.check(-42)).toBe(true);
  });

  it('공 가운데가 목표 상자(공 반지름의 반만큼 넓힘) 안이면 닿음', () => {
    expect(reachedGoal(1700, 150, 1990, 430)).toBe(false);
    expect(reachedGoal(1740, 150, 1990, 430)).toBe(true);
    expect(reachedGoal(2300, 150, 1990, 430)).toBe(false);
  });
});
