import { readFileSync } from 'node:fs';
import JSON5 from 'json5';
import { describe, expect, it } from 'vitest';
import { parseGameConfig } from '../../src/content/schema/config';
import { PRESETS } from '../../src/motion/catalog';
import { presetDuration, presetParams } from '../../src/motion/params';

const config = parseGameConfig(JSON5.parse(readFileSync('config/game.json5', 'utf8')));

describe('움직임 조절값', () => {
  it('값을 빼면 config 기본값', () => {
    expect(presetParams(config, 'sway')).toEqual({ deg: 3, period_sec: 2.8 });
  });

  it('장면 JSON 값이 있으면 그 값', () => {
    expect(presetParams(config, 'bob', { amp_px: 10 })).toEqual({ amp_px: 10, period_sec: 2.4 });
  });

  it('허용 범위를 넘으면 잘라서 쓴다 (안전 장치)', () => {
    expect(presetParams(config, 'sway', { deg: 90 }).deg).toBe(20);
    expect(presetParams(config, 'squash', { amount: -1 }).amount).toBe(0);
  });

  it('모르는 프리셋은 빈 값', () => {
    expect(presetParams(config, 'twirl')).toEqual({});
  });

  it('길이: 한 번 움직임은 dur_sec, 되풀이는 한 주기', () => {
    expect(presetDuration(presetParams(config, 'pop'))).toBe(0.3);
    expect(presetDuration(presetParams(config, 'breathe'))).toBe(3.2);
  });

  it('준비된 프리셋 9종 (말랑·둥실·숨쉬기·흔들·팝 + v0.15 쑥·부르르 + v0.18 깡충·빙글)', () => {
    const ready = Object.entries(PRESETS)
      .filter(([, p]) => p.ready)
      .map(([n]) => n);
    expect(ready.sort()).toEqual([
      'bob',
      'breathe',
      'grow',
      'hop',
      'pop',
      'spin',
      'squash',
      'sway',
      'wiggle',
    ]);
  });

  it('쑥(grow)은 0.2까지 작아질 수 있다 (v0.18 문지기 콩알)', () => {
    expect(PRESETS.grow?.params.scale).toEqual([0.2, 1.5]);
  });
});
