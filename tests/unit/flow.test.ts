import { describe, expect, it } from 'vitest';
import { parseFlowItem, runFlow } from '../../src/logic/flow';

function recorder() {
  const calls: string[] = [];
  const h = {
    line: async (n: string) => void calls.push(`line:${n}`),
    play: async (n: string) => void calls.push(`play:${n}`),
    mission: async (n: string) => void calls.push(`mission:${n}`),
    revive: async () => void calls.push('revive'),
    anim: async (n: string) => void calls.push(`anim:${n}`),
    outroNext: async () => void calls.push('outro_next'),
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

  it('?first는 처음만, ?replay는 다시 할 때만 — 1-4 초대장 흐름 (PR-A2)', async () => {
    const story = [
      'line:intro',
      'line:witch_1',
      'play:solve',
      'revive',
      'line:witch_sad?first',
      'play:invite?first',
      'anim:witch_happy',
      'line:witch_happy?first',
      'anim:quiet?replay',
      'line:outro',
      'outro_next',
    ];
    const first = recorder();
    await runFlow(story, first.h, { replay: false });
    expect(first.calls).toEqual([
      'line:intro',
      'line:witch_1',
      'play:solve',
      'revive',
      'line:witch_sad',
      'play:invite',
      'anim:witch_happy',
      'line:witch_happy',
      'line:outro',
      'outro_next',
    ]);
    const again = recorder();
    await runFlow(story, again.h, { replay: true });
    expect(again.calls).toEqual([
      'greet',
      'play:solve',
      'revive',
      'anim:witch_happy',
      'anim:quiet',
      'line:outro',
      'outro_next',
    ]);
    expect(parseFlowItem('line:witch_sad?first')).toEqual({
      kind: 'line',
      name: 'witch_sad',
      when: 'first',
    });
  });

  it('장면을 떠나면 남은 칸은 하지 않는다', async () => {
    const { calls, h } = recorder();
    let n = 0;
    await runFlow(flow, h, { replay: false, stopped: () => n++ >= 2 });
    expect(calls).toEqual(['line:intro', 'line:problem']);
  });
});
