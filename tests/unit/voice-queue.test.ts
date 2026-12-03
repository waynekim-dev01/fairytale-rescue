import { describe, expect, it } from 'vitest';
import { type Speaker, VoiceQueue } from '../../src/audio/voice-queue';

/** 손으로 끝낼 수 있는 가짜 말하기 */
function fake(log: string[], name: string) {
  let finish: () => void = () => {};
  const speaker: Speaker = {
    run: () =>
      new Promise<void>((resolve) => {
        log.push(`start ${name}`);
        finish = () => {
          log.push(`end ${name}`);
          resolve();
        };
      }),
    stop: () => finish(),
  };
  return { speaker, done: () => finish() };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('대사 우선순위 (설계안 8절)', () => {
  it('정답(1)은 나레이션(3)을 끊는다', async () => {
    const log: string[] = [];
    const q = new VoiceQueue();
    const a = fake(log, 'intro');
    const b = fake(log, 'answer');
    const pa = q.request(3, () => a.speaker);
    await tick();
    const pb = q.request(1, () => b.speaker);
    await tick();
    expect(await pa).toBe('interrupted');
    b.done();
    expect(await pb).toBe('played');
  });

  it('엉뚱한 답(2)은 정답(1) 중이면 빠진다', async () => {
    const log: string[] = [];
    const q = new VoiceQueue();
    const a = fake(log, 'answer');
    q.request(1, () => a.speaker);
    await tick();
    expect(await q.request(2, () => fake(log, 'silly').speaker)).toBe('dropped');
  });

  it('나레이션(3)은 앞 대사가 끝날 때까지 기다린다', async () => {
    const log: string[] = [];
    const q = new VoiceQueue();
    const a = fake(log, 'intro');
    const b = fake(log, 'problem');
    q.request(3, () => a.speaker);
    const pb = q.request(3, () => b.speaker);
    await tick();
    expect(log).toEqual(['start intro']);
    a.done();
    await tick();
    expect(log).toEqual(['start intro', 'end intro', 'start problem']);
    b.done();
    expect(await pb).toBe('played');
  });

  it('기다리는 힌트(4)는 하나만, 새 힌트로 바뀐다', async () => {
    const log: string[] = [];
    const q = new VoiceQueue();
    const a = fake(log, 'intro');
    q.request(3, () => a.speaker);
    const h1 = q.request(4, () => fake(log, 'hint1').speaker);
    q.request(4, () => fake(log, 'hint2').speaker);
    expect(await h1).toBe('dropped');
    a.done();
    await tick();
    expect(log).toContain('start hint2');
    expect(log).not.toContain('start hint1');
  });

  it('장난(5)은 다른 대사 중이면 빠진다', async () => {
    const q = new VoiceQueue();
    q.request(3, () => fake([], 'intro').speaker);
    await tick();
    expect(await q.request(5, () => fake([], 'prank').speaker)).toBe('dropped');
  });

  it('나레이션만 탭으로 넘길 수 있다', async () => {
    const q = new VoiceQueue();
    const p = q.request(3, () => fake([], 'intro').speaker);
    await tick();
    expect(q.skip()).toBe(true);
    expect(await p).toBe('skipped');
    q.request(1, () => fake([], 'answer').speaker);
    await tick();
    expect(q.skip()).toBe(false);
  });
});
