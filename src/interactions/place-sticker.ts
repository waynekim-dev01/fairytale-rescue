import type Phaser from 'phaser';
import { config } from '../app/config';
import { events } from '../app/events';
import { playSfx } from '../audio/sfx';
import { ENGINE_SFX } from '../content/required';
import { cardXs, stageSpan } from '../logic/layout';
import { burst } from '../motion/particles';
import { playOnce } from '../motion/presets';
import { tweenAsync } from '../motion/tween';
import { DemoHand } from '../scene/demo-hand';
import { progress, writeSave } from '../storage/save';
import { theme } from '../ui/theme';
import { ensureTexture, ripple } from '../ui/widgets';
import type { InteractionPlugin, PlayContext, PluginFactory } from './types';

/** 쟁반·스티커 깊이: 장면·그린 선 위, 가방·자막 아래 */
const TRAY_DEPTH = 945;

interface Sticker {
  id: string;
  silly: boolean;
  img: Phaser.GameObjects.Image;
  home: { x: number; y: number };
  placed: boolean;
}

interface Press {
  sticker: Sticker;
  x: number;
  y: number;
  dragging: boolean;
}

/**
 * 스티커 놓기 (기획안 v0.18 1-5 "꿈 꾸미기", 설계안 5-3절 ②).
 * - 무대 아래 쟁반에 스티커가 한 줄 (꿈 스티커 + 엉뚱 스티커 섞어서, 처음부터 다 보임)
 * - 놓는 자리(zone 물체, 꿈 구름) 안으로 끌어다 놓거나 콕-콕 → 그 자리에 붙음. 밖이면 쟁반으로 톡 (말 없음)
 * - 한 장마다 구름이 색을 조금씩 찾고(색 있는 구름을 위에 겹쳐 진하게), 공주(react)가 들썩 + 반짝
 * - smile_at번째엔 smile_line, 엉뚱 스티커는 공주가 흔들 + 음표 + giggle_line
 * - config need장째: 엉뚱 스티커가 있었으면 wake_anim_silly + silly_line, 아니면 wake_anim + thanks_line → 단계 끝
 * - 처음 한 번 시범 (demo:sticker): 손이 첫 스티커를 구름까지 끌어 보이고 쟁반으로 돌려놓음 (세지 않음)
 * 장면을 덮는 조작이라 그동안 장면 물체는 판정하지 않는다 (capturesTaps).
 */
class PlaceSticker implements InteractionPlugin {
  readonly capturesTaps = true;
  private readonly stickers: Sticker[] = [];
  private readonly tray: Phaser.GameObjects.GameObject[] = [];
  private overlay?: Phaser.GameObjects.Image;
  private press?: Press;
  private selected?: Sticker;
  private count = 0;
  private sillyCount = 0;
  private locked = false;
  private stopped = false;
  private readonly use: {
    zone: string;
    stickers: string[];
    silly: string[];
    smile_at: number[];
    smile_line: string;
    giggle_line: string;
    react: string;
    demo_line?: string;
    wake_anim: string;
    wake_anim_silly: string;
    thanks_line: string;
    silly_line: string;
  };

  constructor(private readonly ctx: PlayContext) {
    this.use = ctx.use as unknown as PlaceSticker['use'];
    const { scene, layers } = ctx;
    const c = config.place_sticker;
    const span = stageSpan(config.bag.side, config.bag.width_px, config.screen.design_width);

    // 색 있는 구름: 꿈 구름 그림과 같은 자리·크기로 ui 층(색 그대로)에 겹쳐 두고, 붙일수록 진하게
    const zone = ctx.view.objects.get(this.use.zone)?.sprite;
    if (zone) {
      const b = zone.getBounds();
      this.overlay = scene.add
        .image(b.centerX, b.centerY, zone.texture.key)
        .setDisplaySize(b.width, b.height)
        .setAlpha(0)
        .setDepth(TRAY_DEPTH - 2);
      layers.ui.add(this.overlay);
    }

    // 쟁반: 꿈 스티커 사이사이에 엉뚱 스티커를 섞어 한 줄로 (세 장마다 한 장)
    const order: { id: string; silly: boolean }[] = [];
    const good = [...this.use.stickers];
    const silly = [...this.use.silly];
    while (good.length > 0 || silly.length > 0) {
      for (let k = 0; k < 2 && good.length > 0; k++)
        order.push({ id: good.shift() as string, silly: false });
      const s = silly.shift();
      if (s) order.push({ id: s, silly: true });
    }
    const width = span.x1 - span.x0;
    const xs = cardXs(order.length, c.sticker_px, c.tray_gap_px, width);
    const panelW = order.length * (c.sticker_px + c.tray_gap_px) + c.tray_gap_px;
    const panel = scene.add
      .rectangle(
        span.cx,
        c.tray_y_px,
        Math.min(width, panelW),
        c.sticker_px * 1.2,
        theme.panel,
        0.85,
      )
      .setStrokeStyle(6, theme.panelLine)
      .setDepth(TRAY_DEPTH - 1);
    layers.ui.add(panel);
    this.tray.push(panel);
    order.forEach((o, i) => {
      const x = span.x0 + (xs[i] ?? 0);
      const img = scene.add
        .image(x, c.tray_y_px, ensureTexture(scene, o.id, 256, 256))
        .setDisplaySize(c.sticker_px, c.sticker_px)
        .setDepth(TRAY_DEPTH);
      layers.ui.add(img);
      const sx = img.scaleX;
      img.setScale(0);
      scene.tweens.add({
        targets: img,
        scale: sx,
        delay: i * 60,
        duration: 260,
        ease: 'Back.easeOut',
      });
      this.stickers.push({
        id: o.id,
        silly: o.silly,
        img,
        home: { x, y: c.tray_y_px },
        placed: false,
      });
    });

    if (this.use.demo_line && !progress().seen.includes('demo:sticker')) void this.demo();
  }

  onPointerDown(p: Phaser.Input.Pointer): void {
    if (this.stopped || this.locked) return;
    const s = this.stickerAt(p.x, p.y);
    if (s) this.press = { sticker: s, x: p.x, y: p.y, dragging: false };
  }

  onPointerMove(p: Phaser.Input.Pointer): void {
    const press = this.press;
    if (!press || this.stopped) return;
    if (!press.dragging && Math.hypot(p.x - press.x, p.y - press.y) > config.drag.start_px) {
      press.dragging = true;
      this.select(undefined);
      press.sticker.img.setDepth(TRAY_DEPTH + 5);
      playSfx(ENGINE_SFX.tap);
    }
    if (press.dragging) press.sticker.img.setPosition(p.x, p.y - config.drag.ghost_offset_px);
  }

  onPointerUp(p: Phaser.Input.Pointer): boolean {
    if (this.stopped) return false;
    const press = this.press;
    this.press = undefined;
    if (press?.dragging) {
      press.sticker.img.setDepth(TRAY_DEPTH);
      if (!this.locked && this.inZone(p.x, p.y)) void this.place(press.sticker, p.x, p.y);
      else void this.backHome(press.sticker);
      return true;
    }
    if (this.locked) {
      ripple(this.ctx.scene, p.x, p.y, this.ctx.layers.ui);
      return true;
    }
    // 콕-콕: 스티커를 고르고 구름을 누르면 그 자리에 붙음
    const s = this.stickerAt(p.x, p.y);
    if (s) {
      this.select(this.selected === s ? undefined : s);
      playSfx(ENGINE_SFX.tap);
      this.ctx.meaningful();
      return true;
    }
    if (this.selected && this.inZone(p.x, p.y)) {
      const chosen = this.selected;
      this.select(undefined);
      void this.place(chosen, p.x, p.y);
      return true;
    }
    ripple(this.ctx.scene, p.x, p.y, this.ctx.layers.ui);
    return true;
  }

  /** 힌트 3단계: 아직 안 붙인 스티커 하나가 살짝 들썩 (1초에 한 번 이하) */
  hint(stage: 1 | 2 | 3): boolean {
    if (stage < 3 || this.locked) return false;
    const s = this.stickers.find((x) => !x.placed && !x.silly);
    if (!s) return false;
    void playOnce(this.ctx.scene, s.img, 'pop', { overshoot: 1.15 });
    return true;
  }

  stop(): void {
    this.stopped = true;
    // 붙인 스티커와 색 있는 구름은 남기고(결말 그림), 쟁반과 안 붙인 스티커만 치운다
    for (const o of this.tray) o.destroy();
    for (const s of this.stickers) if (!s.placed) s.img.destroy();
  }

  // ───────────── 안쪽 ─────────────

  private stickerAt(x: number, y: number): Sticker | undefined {
    const r =
      Math.max(config.place_sticker.sticker_px * config.touch.hit_scale, config.touch.min_hit_px) /
      2;
    return this.stickers.find(
      (s) => !s.placed && Math.abs(x - s.home.x) <= r && Math.abs(y - s.home.y) <= r,
    );
  }

  /** 놓는 자리 안인가 (구름 상자의 가운데 zone_inner 비율) */
  private inZone(x: number, y: number): boolean {
    const b = this.ctx.view.boxOf(this.use.zone);
    if (!b) return false;
    const k = config.place_sticker.zone_inner / 2;
    return Math.abs(x - b.x) <= b.w * k && Math.abs(y - b.y) <= b.h * k;
  }

  private select(s: Sticker | undefined): void {
    if (this.selected && !this.selected.placed) {
      const prev = this.selected;
      void tweenAsync(this.ctx.scene, { targets: prev.img, y: prev.home.y, duration: 140 });
    }
    this.selected = s;
    if (s)
      void tweenAsync(this.ctx.scene, {
        targets: s.img,
        y: s.home.y - config.number_cards.lift_px,
        duration: 140,
      });
  }

  private async backHome(s: Sticker): Promise<void> {
    await tweenAsync(this.ctx.scene, {
      targets: s.img,
      x: s.home.x,
      y: s.home.y,
      duration: config.drag.return_sec * 1000,
      ease: 'Quad.easeOut',
    });
  }

  /** 구름에 붙임: 그 자리에 작게, 구름이 색을 조금 찾고 공주가 반응 */
  private async place(s: Sticker, x: number, y: number): Promise<void> {
    const { scene, layers, view } = this.ctx;
    const c = config.place_sticker;
    s.placed = true;
    this.count += 1;
    if (s.silly) this.sillyCount += 1;
    this.ctx.meaningful();
    playSfx(ENGINE_SFX.tap);
    const scale = (s.img.scaleX * c.placed_px) / c.sticker_px;
    void tweenAsync(scene, { targets: s.img, x, y, scale, duration: 180, ease: 'Back.easeOut' });
    burst(scene, layers.ui, 'sparkle', x, y, 'few');
    events.emit({
      ev: 'sticker',
      id: s.id,
      x: Math.round(x),
      y: Math.round(y),
      silly: s.silly,
      n: this.count,
    });
    if (this.overlay)
      void tweenAsync(scene, {
        targets: this.overlay,
        alpha: Math.min(1, this.count / c.need),
        duration: 500,
      });
    const react = view.objects.get(this.use.react)?.sprite;
    const at = view.centerOf(this.use.react);
    if (s.silly) {
      // 엉뚱 스티커: 공주가 자면서 킥킥 (흔들 + 음표)
      if (react) void playOnce(scene, react, 'sway', { deg: 6, period_sec: 0.8 });
      if (at) burst(scene, layers.ui, 'note', at.x, at.y - 120, 'few');
      void this.ctx.say(this.use.giggle_line);
    } else {
      if (react) void playOnce(scene, react, 'pop', { overshoot: 1.06 });
      if (at) burst(scene, layers.ui, 'sparkle', at.x, at.y - 120, 'few');
      if (this.use.smile_at.includes(this.count)) void this.ctx.say(this.use.smile_line);
    }
    if (this.count >= c.need) await this.finish();
  }

  /** need장째: 공주가 깸 → 고마움(엉뚱 스티커가 있었으면 "이상하고 재밌는 꿈") → 단계 끝 */
  private async finish(): Promise<void> {
    this.locked = true;
    for (const s of this.stickers)
      if (!s.placed) void tweenAsync(this.ctx.scene, { targets: s.img, alpha: 0, duration: 300 });
    const silly = this.sillyCount > 0;
    await this.ctx.runAnim(silly ? this.use.wake_anim_silly : this.use.wake_anim);
    if (this.stopped) return;
    await this.ctx.say(silly ? this.use.silly_line : this.use.thanks_line, 3);
    if (this.stopped) return;
    this.ctx.finishStep();
  }

  /** 처음 한 번 시범: 손이 첫 스티커를 구름까지 끌어 보이고 쟁반으로 (붙이지 않음, 세지 않음) */
  private async demo(): Promise<void> {
    const first = this.stickers.find((s) => !s.silly);
    const zone = this.ctx.view.boxOf(this.use.zone);
    if (!first || !zone || !this.use.demo_line) return;
    this.locked = true;
    events.emit({ ev: 'demo', kind: 'sticker', state: 'start' });
    first.img.setAlpha(0.35);
    const hand = new DemoHand(this.ctx.scene, this.ctx.layers.ui);
    await Promise.all([
      this.ctx.say(this.use.demo_line, 3),
      hand.drag(first.home, { x: zone.x, y: zone.y }, first.id),
    ]);
    first.img.setAlpha(1);
    void playOnce(this.ctx.scene, first.img, 'pop');
    const pr = progress();
    if (!pr.seen.includes('demo:sticker')) pr.seen.push('demo:sticker');
    void writeSave();
    events.emit({ ev: 'demo', kind: 'sticker', state: 'end' });
    if (!this.stopped) this.locked = false;
    this.ctx.meaningful();
  }
}

export const placeSticker: PluginFactory = (ctx) => new PlaceSticker(ctx);
