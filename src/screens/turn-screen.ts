import Phaser from 'phaser';
import { config } from '../app/config';
import { playSfx } from '../audio/sfx';
import { ENGINE_SFX } from '../content/required';
import { type TurnData, timeScale } from './transition';

/** 그늘·그림자 띠 그림 (왼쪽 투명 → 오른쪽 검정) */
const GRAD = 'turn_gradient';

/**
 * 넘기는 종이 화면 (기획안 v0.19, 설계안 5-4절). 화면 목록 맨 위에서
 * - 책장 넘기기: 앞 화면 사진이 책등(앞으로 = 왼쪽, 뒤로 = 오른쪽)을 축으로 납작하게 접히며 넘어간다.
 *   가운데쯤 살짝 들리고(커짐), 넘어가는 종이 끝은 그늘이 지고, 드러나는 새 장면 위에는 종이 끝을 따라
 *   부드러운 그림자 띠. 밝기가 깜빡이지 않는다 (진하기만 부드럽게)
 * - 흐려졌다 나타나기: 앞 화면 사진이 투명해지며 새 화면이 드러남
 * 화면 전체를 덮는 누르기 상자가 손가락을 받아서, 그동안 아래 화면은 터치를 못 받는다 (globalTopOnly)
 */
export class TurnScreen extends Phaser.Scene {
  constructor() {
    super('turn');
  }

  create(data: TurnData): void {
    const { design_width: W, design_height: H } = config.screen;
    const c = config.transition;
    const k = timeScale();
    this.ensureGradient();
    // 넘기는 동안 손가락은 여기서 끝 (아래 화면으로 안 감)
    const blocker = this.add.zone(0, 0, W, H).setOrigin(0).setInteractive();
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      // 손가락은 바로 아래 화면으로 — 이 화면이 실제로 닫히기 전에도 가로채지 않게
      blocker.disableInteractive();
      this.input.enabled = false;
      // "다 넘김"은 이 화면이 정말 닫힌 뒤에 알린다 (느린 기기에서 닫히기 전 틈에 누른 손가락이 사라지지 않게)
      const textures = this.textures;
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
        data.onDone();
        // 사진은 이 화면이 닫힌 뒤에 지운다 (그리는 중에 지우면 Phaser가 빈 그림을 그리다 멈춤)
        window.setTimeout(() => {
          if (textures.exists(data.key)) textures.remove(data.key);
        }, 0);
      });
      this.scene.stop();
    };
    if (!this.textures.exists(data.key)) {
      finish();
      return;
    }

    if (data.kind === 'fade') {
      const img = this.add.image(0, 0, data.key).setOrigin(0).setDisplaySize(W, H);
      this.tweens.add({
        targets: img,
        alpha: 0,
        duration: c.fade_sec * k * 1000,
        ease: 'Sine.easeInOut',
        onComplete: finish,
      });
      return;
    }

    const forward = data.dir === 'forward';
    // 책등: 앞으로 넘기면 왼쪽 끝, 뒤로 넘기면 오른쪽 끝
    const spineX = forward ? 0 : W;
    const ox = forward ? 0 : 1;
    // 새 장면 위 그림자 띠 (종이 끝에서 바깥쪽으로 옅어짐) — 종이 아래에 그림
    const shadow = this.add
      .image(0, 0, GRAD)
      .setOrigin(forward ? 0 : 1, 0)
      .setDisplaySize(c.shadow_px, H)
      .setFlipX(forward)
      .setAlpha(0);
    const page = this.add
      .image(spineX, H / 2, data.key)
      .setOrigin(ox, 0.5)
      .setDisplaySize(W, H);
    // 넘어가는 종이 끝 그늘 (책등에서 멀수록 진함)
    const shade = this.add
      .image(spineX, H / 2, GRAD)
      .setOrigin(ox, 0.5)
      .setDisplaySize(W, H)
      .setFlipX(!forward)
      .setAlpha(0);
    const base = { sx: page.scaleX, sy: page.scaleY, gx: shade.scaleX, gy: shade.scaleY };
    playSfx(ENGINE_SFX.page);
    const t = { p: 0 };
    this.tweens.add({
      targets: t,
      p: 1,
      duration: c.page_sec * k * 1000,
      ease: 'Sine.easeIn',
      onUpdate: () => {
        // 책등을 축으로 도는 종이를 위에서 본 폭 = cos(각도), 가운데쯤 들리며 살짝 커짐
        const w = Math.cos((t.p * Math.PI) / 2);
        const lift = 1 + (c.lift_scale - 1) * Math.sin(t.p * Math.PI);
        page.setScale(base.sx * w, base.sy * lift);
        shade.setScale(base.gx * w, base.gy * lift).setAlpha(c.page_shade * t.p);
        const edge = forward ? W * w : W - W * w;
        shadow.setX(edge).setAlpha(c.shadow_alpha * Math.sin(t.p * Math.PI));
      },
      onComplete: finish,
    });
  }

  /** 가로 그러데이션 그림 하나 (처음 한 번 만듦) */
  private ensureGradient(): void {
    if (this.textures.exists(GRAD)) return;
    const tex = this.textures.createCanvas(GRAD, 256, 4);
    if (!tex) return;
    const ctx = tex.getContext();
    const g = ctx.createLinearGradient(0, 0, 256, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,1)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 4);
    tex.refresh();
  }
}
