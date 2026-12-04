import { readFileSync } from 'node:fs';
import JSON5 from 'json5';
import { describe, expect, it } from 'vitest';
import { GameConfigSchema, parseGameConfig } from '../../src/content/schema/config';

const raw = JSON5.parse(readFileSync('config/game.json5', 'utf8'));

describe('config/game.json5', () => {
  it('형식에 맞는다', () => {
    expect(() => parseGameConfig(raw)).not.toThrow();
  });

  it('형 결정 값이 그대로다', () => {
    const c = parseGameConfig(raw);
    expect(c.screen.design_width / c.screen.design_height).toBeCloseTo(16 / 10);
    expect(c.bag.side).toBe('right');
    expect(c.bag.width_px).toBe(280);
    expect(c.draw_connect.anchor_radius_px).toBe(180);
    expect(c.dev.label_mode_default).toBe('scene');
    expect(c.hint.stage1_sec).toBe(15);
    expect(c.hint.stage2_sec).toBe(30);
    expect(c.hint.stage3_sec).toBe(45);
  });

  it('모르는 칸 이름은 오류로 잡는다', () => {
    const broken = { ...raw, hint: { ...raw.hint, stage4_sec: 60 } };
    expect(GameConfigSchema.safeParse(broken).success).toBe(false);
  });

  it('번쩍임 상한은 초당 3번을 넘을 수 없다', () => {
    const broken = { ...raw, safety: { ...raw.safety, max_flash_per_sec: 5 } };
    expect(() => parseGameConfig(broken)).toThrow(/safety\.max_flash_per_sec/);
  });
});
