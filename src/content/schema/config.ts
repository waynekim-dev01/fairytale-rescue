import { z } from 'zod';

/**
 * config/game.json5 의 형식.
 * 칸 이름이 틀리거나 빠지면 오류가 나도록 모두 strictObject(모르는 칸 금지)로 둔다.
 */
const pos = z.number().positive();
const nonneg = z.number().min(0);
const ratio = z.number().min(0).max(1);
const count = z.number().int().min(0);

export const GameConfigSchema = z.strictObject({
  screen: z.strictObject({
    design_width: pos,
    design_height: pos,
    subtitle_band: ratio,
  }),
  ui: z.strictObject({
    title_font_px: pos,
    button_font_px: pos,
    small_font_px: pos,
    credit_font_px: pos,
    margin_px: nonneg,
    tap_ripple_px: pos,
    tap_ripple_sec: pos,
    label_font_px: pos,
    card_w: pos,
    card_h: pos,
    card_gap_px: nonneg,
    card_font_px: pos,
    end_button_px: pos,
    end_stamp_px: pos,
  }),
  actors: z.strictObject({
    hero_w: pos,
    hero_h: pos,
    boogi_px: pos,
  }),
  bag: z.strictObject({
    side: z.enum(['right', 'left']),
    width_px: pos,
    slots: count.min(1),
    deselect_after_use: z.boolean(),
    bare_hand_bag_point_from: count.min(1),
    icon_px: pos,
    slot_gap_px: nonneg,
    pot_w: pos,
    pot_h: pos,
  }),
  pot: z.strictObject({
    capacity: count.min(2),
  }),
  touch: z.strictObject({
    hit_scale: z.number().min(1),
    min_hit_px: pos,
    tap_max_sec: pos,
    tap_max_move_px: pos,
    tap_quick_move_px: pos,
  }),
  draw_connect: z.strictObject({
    anchor_radius_px: pos,
    join_gap_sec: nonneg,
    fade_unconnected_sec: pos,
    line_width_px: pos,
    point_gap_px: pos,
    rainbow_width_px: pos,
    drop_px: nonneg,
    drop_sec: pos,
    anchor_reveal_alpha: z.number().gt(0).max(1),
    anchor_reveal_sec: nonneg,
  }),
  tap_mash: z.strictObject({
    min_rate_per_sec: pos,
    window_sec: pos,
    success_fill: ratio,
    fill_per_sec: pos,
    help_fill_sec: pos,
    gauge_w_px: pos,
    gauge_h_px: pos,
    gauge_top_px: pos,
  }),
  number_cards: z.strictObject({
    wrong_before_help: count.min(1),
    card_w_px: pos,
    card_h_px: pos,
    card_gap_px: nonneg,
    card_font_px: pos,
    card_y_px: pos,
    lift_px: nonneg,
    help_step_sec: pos,
  }),
  hint: z.strictObject({
    stage1_sec: pos,
    stage2_sec: pos,
    stage3_sec: pos,
    narrow_after_sec: pos,
    narrow_to_tools: count.min(1),
    board_puzzle_max_sec: pos,
    board_puzzle_speedup: z.number().gt(0).max(1),
    glow_per_sec: z.number().gt(0).max(3),
    point_share: ratio,
    point_hold_sec: pos,
    narrow_pulse_sec: pos,
  }),
  prank: z.strictObject({
    same_limit: count.min(1),
  }),
  mission: z.strictObject({
    stone_min: count,
    stone_max: count,
    wrong_before_count_together: count.min(1),
    count_step_sec: pos,
    item_px: pos,
    item_gap_px: nonneg,
    group_gap_px: nonneg,
    items_y_px: pos,
    faded_alpha: ratio,
    stone_px: pos,
    stone_gap_px: nonneg,
    stones_y_px: pos,
    stone_font_px: pos,
  }),
  anim: z.strictObject({
    correct_min_sec: pos,
    correct_max_sec: pos,
    silly_min_sec: pos,
    silly_max_sec: pos,
    wait_sec: z.strictObject({ short: pos, mid: pos, long: pos }),
    particles: z.strictObject({ few: count, some: count, many: count }),
    hero_walk_px_per_sec: pos,
  }),
  still: z.strictObject({
    saturation: ratio,
    paper_strength: ratio,
    breathe_scale: nonneg,
    line_jitter_px: nonneg,
    line_jitter_per_sec: z.number().min(0).max(3),
  }),
  revive: z.strictObject({
    bleed_sec: pos,
    edge_softness: ratio,
    alive_delay_sec: nonneg,
  }),
  presets: z.record(z.string(), z.record(z.string(), z.number())),
  safety: z.strictObject({
    max_flash_per_sec: z.number().gt(0).max(3),
    shake_max_px: nonneg,
    shake_max_sec: nonneg,
  }),
  perf: z.strictObject({
    target_fps: pos,
    max_moving: count,
    max_particles: count,
  }),
  audio: z.strictObject({
    vo_volume: ratio,
    sfx_volume: ratio,
    bgm_volume: ratio,
    bgm_duck_to: ratio,
    sfx_max_at_once: count.min(1),
    sfx_same_gap_sec: nonneg,
    narration_max_sec: pos,
    line_gap_sec: nonneg,
  }),
  subtitle: z.strictObject({
    font_px: pos,
    warn_chars: count,
    max_chars: count,
    min_show_sec: pos,
    tail_sec: nonneg,
    sec_per_char: pos,
  }),
  lines: z.strictObject({
    warn_chars: count,
  }),
  voice: z.strictObject({
    lang: z.string(),
    /** 화자(대사표 "화자" 칸)별 기기 음성 높이 */
    speakers: z.record(z.string().min(1), z.strictObject({ pitch: z.number().min(0).max(2) })),
    default_speaker: z.string().min(1),
    speed: z.record(z.string(), z.number().min(0.1).max(10)),
  }),
  check: z.strictObject({
    max_scene_sec: pos,
    max_extras: count,
    min_correct: count,
    min_hidden: count,
    min_silly: count,
    prank_min: count,
    prank_max: count,
    tools_min: count,
    tools_max: count,
    unused_tools_min: count,
    unused_tools_max: count,
    same_interaction_per_chapter: count.min(1),
    scene_budget_mb: pos,
    banned_words: z.array(z.string().min(1)),
  }),
  dev: z.strictObject({
    corner_px: pos,
    corner_hold_sec: pos,
    label_mode_default: z.enum(['scene', 'on', 'off']),
  }),
  map: z.strictObject({
    unlock_in_order: z.boolean(),
    hero_scale: pos,
    boogi_scale: pos,
    hop_sec: pos,
    hop_height_px: nonneg,
    max_hops: count.min(1),
    stone_gap_px: pos,
    stone_zigzag_px: nonneg,
    stone_w: pos,
    stone_h: pos,
    start_delay_sec: nonneg,
    title_font_px: pos,
    stamp_px: pos,
    stamp_gap_px: nonneg,
    lock_px: pos,
    next_glow_per_sec: pos,
    home_button_px: pos,
    stone_clear_px: z.strictObject({ top: nonneg, bottom: nonneg, side: nonneg }),
    trail_px: pos,
    castle_px: pos,
    trail_sec: pos,
  }),
  story: z.strictObject({
    tap_nudge_sec: pos,
    dark_alpha: z.number().min(0).max(1),
    open_flash_sec: pos,
    open_fade_sec: pos,
    pass_sec: pos,
    talk_bounce: z.number().min(1).max(1.3),
  }),
  log: z.strictObject({
    keep_sessions: count.min(1),
    playtest_over_budget: pos,
    playtest_hint3_share: ratio,
  }),
  preload: z.strictObject({
    next_scene: z.boolean(),
  }),
});

export type GameConfig = z.infer<typeof GameConfigSchema>;

/** 검사를 통과하면 config를 돌려주고, 아니면 어느 칸이 틀렸는지 한국어로 알려 준다. */
export function parseGameConfig(raw: unknown): GameConfig {
  const result = GameConfigSchema.safeParse(raw);
  if (result.success) return result.data;
  const lines = result.error.issues.map((i) => `- ${i.path.join('.') || '(전체)'}: ${i.message}`);
  throw new Error(`config/game.json5 형식이 맞지 않아요.\n${lines.join('\n')}`);
}
