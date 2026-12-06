import Phaser from 'phaser';
import { config } from '../app/config';
import { events } from '../app/events';
import { voice } from '../app/voice';
import { playSfx } from '../audio/sfx';
import { ENGINE_SFX } from '../content/required';
import type { ChoiceMission } from '../content/schema/scene';
import type { InteractionPlugin } from '../interactions/types';
import { cardXs, fitScale, stageSpan } from '../logic/layout';
import { MissionTry } from '../logic/mission';
import { burst } from '../motion/particles';
import { playOnce } from '../motion/presets';
import { tweenAsync } from '../motion/tween';
import { theme } from '../ui/theme';
import { ensureTexture, ripple } from '../ui/widgets';
import type { MissionHost } from './mission-board';

const BOARD_DEPTH = 950;

interface Pick {
  obj: Phaser.GameObjects.Image;
  x: number;
  y: number;
  index: number;
}

/**
 * 고르기 미션 판 (기획안 v0.18 1-1 모양·1-3 색, 설계안 5-3절 ③).
 * - 고를 것들이 크게 한 줄. shape면 위에 자물쇠 판(구멍 모양은 코드가 그림), color면 같은 그림을 tint로 물들임
 * - 묻는 대사(ask)로 묻고, 맞으면 반짝 + 정답 대사(right) (모양이면 열쇠가 자물쇠로 날아감)
 * - 틀리면 "틀렸어" 없이 흔들리기만. config mission.wrong_before_count_together번째엔 부기가 맞는 것으로
 *   날아가 가리키며 정답 대사 → 그대로 진행
 * 장면 위를 덮는 판이라, 그동안 장면 물체는 판정하지 않는다 (capturesTaps).
 */
export class ChoiceBoard implements InteractionPlugin {
  readonly capturesTaps = true;
  private readonly root: Phaser.GameObjects.Container;
  private readonly picks: Pick[] = [];
  private readonly judge: MissionTry;
  private lock?: { x: number; y: number };
  private locked = false;
  private stopped = false;
  private readonly span = stageSpan(
    config.bag.side,
    config.bag.width_px,
    config.screen.design_width,
  );

  constructor(
    private readonly host: MissionHost,
    private readonly m: ChoiceMission,
    private readonly asked: number,
    private readonly done: () => void,
  ) {
    const { scene, layers } = host;
    const c = config.mission;
    this.judge = new MissionTry(asked, c.wrong_before_count_together);
    const stageH = config.screen.design_height * (1 - config.screen.subtitle_band);
    this.root = scene.add.container(0, 0).setDepth(BOARD_DEPTH);
    layers.ui.add(this.root);
    this.root.add(
      scene.add
        .rectangle(this.span.x0, 0, this.span.x1 - this.span.x0, stageH, theme.panel, 0.4)
        .setOrigin(0),
    );
    const choice = m.choices[asked];
    if (m.kind === 'shape' && choice?.shape) this.drawLock(choice.shape);

    // 고를 것들: 데이터 순서대로 한 줄
    const size = c.choice_px;
    const xs = cardXs(m.choices.length, size, c.choice_gap_px, this.span.x1 - this.span.x0);
    m.choices.forEach((ch, i) => {
      const x = this.span.x0 + (xs[i] ?? 0);
      const img = scene.add.image(x, c.choice_y_px, ensureTexture(scene, ch.img, size, size));
      const s = fitScale(img.width, img.height, size, size);
      img.setScale(0);
      if (m.kind === 'color' && ch.tint)
        img.setTint(Phaser.Display.Color.HexStringToColor(ch.tint).color);
      this.root.add(img);
      this.picks.push({ obj: img, x, y: c.choice_y_px, index: i });
      scene.tweens.add({
        targets: img,
        scale: s,
        delay: i * 120,
        duration: 280,
        ease: 'Back.easeOut',
      });
    });

    if (choice) {
      voice.markGuide(choice.ask); // 다시 듣기(귀)가 미션 질문을 다시 말하게
      void host.say(choice.ask, 1);
    }
  }

  onPointerUp(p: Phaser.Input.Pointer): boolean {
    if (this.stopped) return false;
    if (p.x < this.span.x0 || p.x > this.span.x1) return false;
    const r = (config.mission.choice_px * config.touch.hit_scale) / 2;
    const hit = this.picks.find((s) => Math.abs(p.x - s.x) <= r && Math.abs(p.y - s.y) <= r);
    if (hit && !this.locked) void this.pick(hit);
    else if (!hit) ripple(this.host.scene, p.x, p.y, this.host.layers.ui);
    return true;
  }

  stop(): void {
    this.stopped = true;
    this.root.destroy();
  }

  // ───────────── 안쪽 ─────────────

  /** 자물쇠 판: 둥근 쇠판 + 테두리 못 + 가운데 구멍(별·하트·동그라미) */
  private drawLock(shape: 'star' | 'heart' | 'circle'): void {
    const { scene } = this.host;
    const c = config.mission;
    const x = this.span.cx;
    const y = c.lock_y_px;
    const r = c.lock_px / 2;
    this.lock = { x, y };
    const g = scene.add.graphics();
    g.fillStyle(theme.lockRim, 1).fillCircle(x, y, r);
    g.fillStyle(theme.lockPlate, 1).fillCircle(x, y, r * 0.88);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      g.fillStyle(theme.lockRim, 1).fillCircle(
        x + Math.cos(a) * r * 0.74,
        y + Math.sin(a) * r * 0.74,
        r * 0.06,
      );
    }
    g.fillStyle(theme.lockHole, 1);
    const h = r * 0.42; // 구멍 크기
    if (shape === 'circle') g.fillCircle(x, y, h * 0.85);
    else if (shape === 'star') {
      const pts: Phaser.Math.Vector2[] = [];
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const rr = i % 2 === 0 ? h : h * 0.45;
        pts.push(new Phaser.Math.Vector2(x + Math.cos(a) * rr, y + Math.sin(a) * rr));
      }
      g.fillPoints(pts, true);
    } else {
      // 하트: 동그라미 둘 + 아래 세모
      const k = h * 0.52;
      g.fillCircle(x - k * 0.95, y - k * 0.35, k);
      g.fillCircle(x + k * 0.95, y - k * 0.35, k);
      g.fillTriangle(x - k * 1.9, y - k * 0.1, x + k * 1.9, y - k * 0.1, x, y + h * 1.05);
    }
    g.setAlpha(0);
    this.root.add(g);
    scene.tweens.add({ targets: g, alpha: 1, duration: 300 });
  }

  private async pick(s: Pick): Promise<void> {
    playSfx(ENGINE_SFX.tap);
    const result = this.judge.pick(s.index);
    const choice = this.m.choices[s.index];
    events.emit({
      ev: 'mission',
      id: this.m.id,
      picked: choice?.id ?? '',
      right: result === 'right',
    });
    if (result === 'right') {
      this.locked = true;
      await this.celebrate(s);
      return this.finish();
    }
    // 틀렸다고 하지 않는다: 살짝 흔들림
    void playOnce(this.host.scene, s.obj, 'sway', { deg: 8, period_sec: 0.6 });
    if (result === 'try_again') return;
    this.locked = true;
    await this.pointRight();
  }

  /** 맞음: 반짝 + (모양이면 열쇠가 자물쇠로 날아감) + 정답 대사 */
  private async celebrate(s: Pick): Promise<void> {
    const { scene, layers } = this.host;
    playSfx(ENGINE_SFX.win);
    burst(scene, layers.ui, 'sparkle', s.x, s.y, 'some');
    const right = this.m.choices[s.index]?.right;
    const speech = right ? this.host.say(right, 1) : Promise.resolve();
    if (this.lock) {
      await tweenAsync(scene, {
        targets: s.obj,
        x: this.lock.x,
        y: this.lock.y,
        duration: config.mission.choice_fly_sec * 1000,
        ease: 'Sine.easeInOut',
      });
      burst(scene, layers.ui, 'sparkle', this.lock.x, this.lock.y, 'some');
    } else {
      await playOnce(scene, s.obj, 'pop', { overshoot: 1.25 });
    }
    await speech;
  }

  /** 부기가 맞는 것으로 날아가 가리키고 정답 대사 → 진행 */
  private async pointRight(): Promise<void> {
    const { view } = this.host;
    const right = this.picks.find((p) => p.index === this.asked);
    if (!right || this.stopped) return this.finish();
    const boogi = view.boogi;
    const home = { x: boogi.x, y: boogi.y };
    events.emit({
      ev: 'mission',
      id: this.m.id,
      picked: this.m.choices[this.asked]?.id ?? '',
      right: true,
      helped: true,
    });
    await tweenAsync(this.host.scene, {
      targets: boogi,
      x: right.x,
      y: right.y - config.mission.choice_px / 2 - config.actors.boogi_px / 2,
      duration: 500,
      ease: 'Sine.easeInOut',
    });
    if (this.stopped) return;
    await this.celebrate(right);
    void tweenAsync(this.host.scene, {
      targets: boogi,
      ...home,
      duration: 500,
      ease: 'Sine.easeInOut',
    });
    this.finish();
  }

  private finish(): void {
    if (this.stopped) return;
    this.done();
  }
}
