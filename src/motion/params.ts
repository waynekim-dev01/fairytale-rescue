import type { GameConfig } from '../content/schema/config';
import { PRESETS } from './catalog';

/**
 * 프리셋 조절값 정하기 (Phaser 없음 — 시험할 수 있게).
 * 장면 JSON 값이 없으면 config 기본값, 있으면 그 값을 catalog 허용 범위 안으로 자른다.
 * (check-content G1이 범위 밖 값을 막지만, 게임도 한 번 더 지킨다.)
 */
export function presetParams(
  config: GameConfig,
  name: string,
  spec: Record<string, unknown> = {},
): Record<string, number> {
  const info = PRESETS[name];
  if (!info) return {};
  const defaults = config.presets[name] ?? {};
  const out: Record<string, number> = {};
  for (const [key, [min, max]] of Object.entries(info.params)) {
    const raw = typeof spec[key] === 'number' ? (spec[key] as number) : defaults[key];
    if (raw === undefined) continue;
    out[key] = Math.min(max, Math.max(min, raw));
  }
  return out;
}

/** 움직임 하나의 길이(초): 한 번 움직이는 프리셋은 dur_sec, 되풀이 프리셋은 한 주기 */
export function presetDuration(params: Record<string, number>): number {
  return params.dur_sec ?? params.period_sec ?? 0;
}
