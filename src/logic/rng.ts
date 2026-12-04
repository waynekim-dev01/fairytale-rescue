/**
 * 게임의 무작위 (설계안 6-2절). 미션 문제 고르기처럼 "판마다 달라지는 것"은 모두 여기서 뽑는다.
 * 배포 빌드는 Math.random, 브라우저 시험 빌드는 씨앗을 고정해 늘 같은 순서로 (main.ts).
 * Phaser·브라우저 없음 — 시험할 수 있게.
 */
export type Rand = () => number;

/** 씨앗이 같으면 늘 같은 0~1 수열 (mulberry32) */
export function seeded(seed: number): Rand {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let current: Rand = Math.random;

/** 게임 안 무작위 0 이상 1 미만 */
export function gameRandom(): number {
  return current();
}

/** 시험 빌드: 씨앗 고정 */
export function setRandomSeed(seed: number): void {
  current = seeded(seed);
}

/** 0 ~ n-1 중 하나 (빼고 싶은 번호가 있으면 뺌, 다 빠지면 그대로) */
export function pickIndex(n: number, exclude: number | undefined, random: Rand): number {
  if (n <= 1) return 0;
  const choices = Array.from({ length: n }, (_, i) => i).filter((i) => i !== exclude);
  return choices[Math.floor(random() * choices.length)] ?? 0;
}
