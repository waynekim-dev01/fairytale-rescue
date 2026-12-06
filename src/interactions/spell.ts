import type Phaser from 'phaser';
import { config } from '../app/config';
import { content } from '../app/content';
import { events } from '../app/events';
import { voice } from '../app/voice';
import { playSfx } from '../audio/sfx';
import { ENGINE_SFX } from '../content/required';
import { stageSpan } from '../logic/layout';
import { burst } from '../motion/particles';
import { playOnce } from '../motion/presets';
import { theme } from '../ui/theme';
import type { InteractionPlugin, PlayContext, PluginFactory } from './types';

const SPELL_DEPTH = 950;
/** 불이 켜진 덩어리 글자 색 (반짝 금빛) */
const LIT = '#ffb000';

/**
 * 주문 따라 하기 (기획안 v0.18 1-5, 설계안 5-3절 ②). 마이크는 쓰지 않는다.
 * - 주문 글자가 덩어리(parts — 대사 하나씩)로 한 줄에 크게 뜬다 (처음엔 흐리게)
 * - 화면을 한 번 누를 때마다 다음 덩어리에 불이 켜지며 부기가 그 덩어리를 말한다
 * - 안 눌러도 config spell.auto_sec 뒤 저절로 다음 덩어리 (못 해도 진행)
 * - 다 켜지고 마지막 말이 끝나면 단계 끝
 * 장면을 덮는 조작이라 그동안 장면 물체는 판정하지 않는다 (capturesTaps).
 */
class Spell implements InteractionPlugin {
  readonly capturesTaps = true;
  private readonly parts: string[];
  private readonly texts: Phaser.GameObjects.Text[] = [];
  private readonly root: Phaser.GameObjects.Container;
  private lit = 0;
  private timer?: number;
  private stopped = false;
  private finishing = false;

  constructor(private readonly ctx: PlayContext) {
    const { scene, layers } = ctx;
    const c = config.spell;
    this.parts = Array.isArray(ctx.use.parts) ? ctx.use.parts.map(String) : [];
    const span = stageSpan(config.bag.side, config.bag.width_px, config.screen.design_width);
    this.root = scene.add.container(0, 0).setDepth(SPELL_DEPTH);
    layers.ui.add(this.root);
    for (const id of this.parts) {
      const row = content.lines.resolve(id)[0];
      const t = scene.add
        .text(0, c.y_px, (row?.text || row?.subtitle || id).trim(), {
          fontFamily: theme.font,
          fontSize: `${c.font_px}px`,
          fontStyle: 'bold',
          color: theme.ink,
          stroke: '#ffffff',
          strokeThickness: 14,
        })
        .setOrigin(0.5)
        .setAlpha(0.35);
      this.texts.push(t);
    }
    // 한 줄로 가운데 맞춤 — 무대보다 넓으면 글자를 줄인다
    const room = (span.x1 - span.x0) * 0.92;
    const raw =
      this.texts.reduce((s, t) => s + t.width, 0) + c.gap_px * Math.max(0, this.texts.length - 1);
    if (raw > room) for (const t of this.texts) t.setFontSize(Math.floor((c.font_px * room) / raw));
    const total =
      this.texts.reduce((s, t) => s + t.width, 0) + c.gap_px * Math.max(0, this.texts.length - 1);
    let x = span.cx - total / 2;
    for (const t of this.texts) {
      t.setX(x + t.width / 2);
      x += t.width + c.gap_px;
    }
    const pad = c.font_px * 0.4;
    this.root.add(
      scene.add
        .rectangle(span.cx, c.y_px, total + pad * 2, c.font_px * 1.6, theme.panel, 0.8)
        .setStrokeStyle(6, theme.panelLine),
    );
    this.root.add(this.texts);
    // 다시 듣기(귀)는 주문 첫 덩어리를
    if (this.parts[0]) voice.markGuide(this.parts[0]);
    this.armAuto();
  }

  onPointerUp(): boolean {
    if (this.stopped) return false;
    this.lightNext(false);
    return true;
  }

  stop(): void {
    this.stopped = true;
    window.clearTimeout(this.timer);
    this.root.destroy();
  }

  private armAuto(): void {
    window.clearTimeout(this.timer);
    if (this.stopped || this.lit >= this.parts.length) return;
    this.timer = window.setTimeout(() => this.lightNext(true), config.spell.auto_sec * 1000);
  }

  /** 다음 덩어리에 불을 켜고 부기가 말함. 마지막이면 말이 끝난 뒤 단계 끝 */
  private lightNext(auto: boolean): void {
    if (this.stopped || this.lit >= this.parts.length) return;
    const i = this.lit;
    this.lit += 1;
    const t = this.texts[i];
    const id = this.parts[i];
    if (!t || !id) return;
    if (!auto) this.ctx.meaningful();
    events.emit({ ev: 'spell', n: this.lit, auto });
    t.setColor(LIT).setAlpha(1);
    void playOnce(this.ctx.scene, t, 'pop', { overshoot: 1.2 });
    playSfx(ENGINE_SFX.win);
    burst(this.ctx.scene, this.ctx.layers.ui, 'sparkle', t.x, t.y, 'few');
    const speech = this.ctx.say(id);
    if (this.lit < this.parts.length) {
      this.armAuto();
      return;
    }
    void this.finish(speech);
  }

  private async finish(speech: Promise<unknown>): Promise<void> {
    if (this.finishing) return;
    this.finishing = true;
    window.clearTimeout(this.timer);
    await speech;
    if (this.stopped) return;
    this.ctx.finishStep();
  }
}

export const spell: PluginFactory = (ctx) => new Spell(ctx);
