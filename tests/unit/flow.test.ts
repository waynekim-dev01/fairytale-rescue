import { describe, expect, it } from 'vitest';
import { runFlow } from '../../src/logic/flow';

function recorder() {
  const calls: string[] = [];
  const h = {
    line: async (n: string) => void calls.push(`line:${n}`),
    play: async (n: string) => void calls.push(`play:${n}`),
    mission: async (n: string) => void calls.push(`mission:${n}`),
    revive: async () => void calls.push('revive'),
    replayGreeting: async () => void calls.push('greet'),
  };
  return { calls, h };
}

const flow = [
  'line:intro',
  'line:problem',
  'play:shield',
  'line:demo',
  'play:solve',
  'revive',
  'mission:m',
  'line:outro',
];

describe('장면 순서 진행자', () => {
  it('flow 목록 순서 그대로 돈다', async () => {
    const { calls, h } = recorder();
    await runFlow(flow, h, { replay: false });
    expect(calls).toEqual(flow);
  });

  it('다시 하기면 첫 놀이 전 대사를 건너뛰고 인사 한 번만', async () => {
    const { calls, h } = recorder();
    await runFlow(flow, h, { replay: true });
    expect(calls).toEqual([
      'greet',
      'play:shield',
      'line:demo',
      'play:solve',
      'revive',
      'mission:m',
      'line:outro',
    ]);
  });

  it('장면을 떠나면 남은 칸은 하지 않는다', async () => {
    const { calls, h } = recorder();
    let n = 0;
    await runFlow(flow, h, { replay: false, stopped: () => n++ >= 2 });
    expect(calls).toEqual(['line:intro', 'line:problem']);
  });
});
