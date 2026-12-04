import Phaser from 'phaser';
import { config } from '../app/config';
import { burst } from '../motion/particles';
import { startLoop, stopLoop } from '../motion/presets';
import type { Layers } from './layers';

/**
 * 멈춤 → 살아남을 쓰는 화면이 알려 줄 것 (장면 화면·지도 화면이 각각 채움).
 * 물체마다 ID로 부른다. 장면 내용은 모른다.
 */
export interface StillHost {
  /** 멈춘 동안 모두 똑같이 아주 조금 숨쉬는 받침 (누를 수 있는 것) */
  breathers(): { id: string; holder: Phaser.GameObjects.Container }[];
  /** 색 구멍을 뚫을 물체 상자 (가운데 좌표·크기) */
  boxOf(id: string): { x: number; y: number; w: number; h: number } | undefined;
  /** 살아난 뒤 움직임 (물체마다) */
  alives(): {
    id: string;
    holder: Phaser.GameObjects.Container;
    preset: string;
    spec: Record<string, unknown>;
  }[];
  /** 장면 전체가 살아날 때 함께 숨쉬는 주인공·부기 (지도에선 없음) */
  actors(): { hero?: Phaser.GameObjects.Container; boogi?: Phaser.GameObjects.Container };
}

/**
 * 멈춤 → 살아남 (설계안 9절, 기획안 9장 움직임 설계).
 *
 * 카메라 3대로 그린다:
 *   ① 컬러 카메라: 동화책 그림을 원래 색으로
 *   ② 멈춤 카메라: 같은 그림을 회색 + 종이 질감 + 연필 선 떨림으로, ①을 덮는다
 *   ③ 부품 카메라: 가방·자막·라벨 (늘 원래 색, 맨 위)
 * 색이 돌아올 때는 ②에 물감 번지듯 커지는 구멍(가림막)을 뚫어 그 자리부터 ①의 컬러가 보이게 한다.
 * WebGL이 안 되는 기기에서는 ②를 만들지 않는다 (처음부터 컬러, 움직임만 바뀜).
 */

interface Bloom {
  x: number;
  y: number;
  r: number;
  seed: number;
}

/** 물감 번짐 모양: 가운데 원 + 가장자리에 울퉁불퉁한 작은 원들, 바깥으로 갈수록 옅게 */
function drawBlooms(g: Phaser.GameObjects.Graphics, blooms: Bloom[], softness: number): void {
  g.clear();
  const rings = [
    { k: 1 + softness * 2, a: 0.3 },
    { k: 1 + softness, a: 0.6 },
    { k: 1, a: 1 },
  ];
  for (const b of blooms) {
    if (b.r <= 0) continue;
    for (const ring of rings) {
      const rr = b.r * ring.k;
      g.fillStyle(0xffffff, ring.a);
      g.fillCircle(b.x, b.y, rr);
      for (let i = 0; i < 14; i++) {
        const n1 = Math.sin(b.seed * 13.7 + i * 2.3) * 0.5 + 0.5;
        const n2 = Math.sin(b.seed * 7.1 + i * 5.9) * 0.5 + 0.5;
        const ang = (i / 14) * Math.PI * 2 + b.seed;
        const d = rr * (0.8 + 0.25 * n1);
        g.fillCircle(b.x + Math.cos(ang) * d, b.y + Math.sin(ang) * d, rr * (0.2 + 0.18 * n2));
      }
    }
  }
}

/** 종이 질감 그림을 코드로 만든다 (그림 파일이 필요 없음) */
function makePaperTexture(scene: Phaser.Scene, key: string): void {
  if (scene.textures.exists(key)) return;
  const size = 256;
  const tex = scene.textures.createCanvas(key, size, size);
  if (!tex) return;
  const ctx = tex.getContext();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);
  const img = ctx.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 225 + Math.floor(Math.random() * 30);
    img.data[i] = v;
    img.data[i + 1] = v - 3;
    img.data[i + 2] = v - 10;
  }
  ctx.putImageData(img, 0, 0);
  // 종이 섬유 결
  ctx.strokeStyle = 'rgba(160,150,130,0.18)';
  for (let i = 0; i < 60; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (Math.random() - 0.5) * 40, y + (Math.random() - 0.5) * 12);
    ctx.stroke();
  }
  tex.refresh();
}

export class StillAlive {
  private stillCam?: Phaser.Cameras.Scene2D.Camera;
  private paper?: Phaser.GameObjects.TileSprite;
  private bleed?: Phaser.GameObjects.Graphics;
  private readonly blooms: Bloom[] = [];
  private jitter?: ReturnType<typeof setInterval>;
  private readonly stillLoops = new Map<string, Phaser.Tweens.Tween | null>();
  private readonly stillHolders = new Map<string, Phaser.GameObjects.Container>();
  private readonly aliveLoops: {
    tw: Phaser.Tweens.Tween | null;
    holder: Phaser.GameObjects.Container;
  }[] = [];
  private revived = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly layers: Layers,
    private readonly host: StillHost,
  ) {
    const { design_width: W, design_height: H } = config.screen;
    const main = scene.cameras.main;
    main.ignore(layers.ui);

    if (scene.game.renderer.type === Phaser.WEBGL) {
      const cam = scene.cameras.add(0, 0, W, H, false, 'still');
      cam.ignore(layers.ui);
      const gray = cam.filters.internal.addColorMatrix();
      gray.colorMatrix.saturate(config.still.saturation - 1);
      this.bleed = scene.make.graphics({}, false);
      cam.filters.internal.addMask(this.bleed, true);
      this.stillCam = cam;

      makePaperTexture(scene, 'paper_texture');
      this.paper = scene.add
        .tileSprite(0, 0, W, H, 'paper_texture')
        .setOrigin(0)
        .setDepth(1000)
        .setBlendMode(Phaser.BlendModes.MULTIPLY)
        .setAlpha(config.still.paper_strength);
      layers.stage.add(this.paper);
      main.ignore(this.paper);

      // 연필 선 떨림: 멈춤 카메라를 아주 조금씩 흔든다 (밝기는 안 바뀜 — 번쩍임 아님)
      const px = config.still.line_jitter_px;
      const per = config.still.line_jitter_per_sec;
      if (px > 0 && per > 0) {
        this.jitter = setInterval(() => {
          cam.setScroll((Math.random() - 0.5) * 2 * px, (Math.random() - 0.5) * 2 * px);
        }, 1000 / per);
      }
    }

    const uiCam = scene.cameras.add(0, 0, W, H, false, 'ui');
    uiCam.ignore(layers.stage);

    // 멈춘 동안: 누를 수 있는 것만, 모두 똑같이 아주 조금 숨쉬기 (정답만 튀지 않게 — 장면 JSON으로 못 바꿈)
    for (const { id, holder } of host.breathers()) {
      this.stillHolders.set(id, holder);
      this.stillLoops.set(
        id,
        startLoop(scene, holder, 'breathe', { scale: config.still.breathe_scale }),
      );
    }

    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.destroy());
  }

  get isRevived(): boolean {
    return this.revived;
  }

  /**
   * 물체 하나만 먼저 색을 돌려준다 (예: 1-4 방패, 지도에서 깬 장소).
   * instant: 번지지 않고 바로 (지도를 열 때 이미 깬 장소), alive: 숨쉬기를 멈추고 살아난 움직임 시작
   */
  async reviveObject(
    id: string,
    opts: { instant?: boolean; alive?: boolean; sec?: number } = {},
  ): Promise<void> {
    const box = this.host.boxOf(id);
    if (!box || this.revived) return;
    const bloom = { x: box.x, y: box.y, r: 0, seed: this.blooms.length + 1 };
    const radius = Math.max(box.w, box.h) * 0.6;
    if (opts.instant) {
      bloom.r = radius;
      this.blooms.push(bloom);
      if (this.bleed) drawBlooms(this.bleed, this.blooms, config.revive.edge_softness);
    } else {
      await this.grow(bloom, radius, opts.sec ?? 0.7);
    }
    if (opts.alive) this.startAliveFor(id);
  }

  /**
   * 물감 구멍 하나를 그 자리에 (지도의 성 쪽 물감 길, PR-A2).
   * instant면 바로, 아니면 sec 동안 자란다. 이미 전체가 살아났으면 아무것도 안 함.
   */
  async bloomAt(
    x: number,
    y: number,
    r: number,
    opts: { instant?: boolean; sec?: number } = {},
  ): Promise<void> {
    if (this.revived || !this.bleed) return;
    const b = { x, y, r: 0, seed: this.blooms.length + 1.7 };
    if (opts.instant) {
      b.r = r;
      this.blooms.push(b);
      drawBlooms(this.bleed, this.blooms, config.revive.edge_softness);
      return;
    }
    await this.grow(b, r, opts.sec ?? 0.5);
  }

  /** 물체 하나: 멈춘 숨쉬기를 멈추고 살아난 움직임 시작 */
  private startAliveFor(id: string): void {
    const holder = this.stillHolders.get(id);
    if (holder) stopLoop(this.stillLoops.get(id) ?? null, holder);
    this.stillLoops.delete(id);
    const a = this.host.alives().find((x) => x.id === id);
    if (a && this.aliveLoops.length < config.perf.max_moving) {
      this.aliveLoops.push({
        tw: startLoop(this.scene, a.holder, a.preset, a.spec),
        holder: a.holder,
      });
    }
  }

  /** 장면 전체: origin 자리부터 색이 번져 화면을 채우고, 배경이 움직이기 시작한다 */
  async reviveAll(origin: { x: number; y: number }): Promise<void> {
    if (this.revived) return;
    const { design_width: W, design_height: H } = config.screen;
    const far = Math.max(
      Math.hypot(origin.x, origin.y),
      Math.hypot(W - origin.x, origin.y),
      Math.hypot(origin.x, H - origin.y),
      Math.hypot(W - origin.x, H - origin.y),
    );
    burst(this.scene, this.layers.stage, 'sparkle', origin.x, origin.y, 'some');
    await this.grow({ ...origin, r: 0, seed: 0.37 }, far * 1.1, config.revive.bleed_sec);
    this.revived = true;
    if (this.jitter) clearInterval(this.jitter);
    this.stillCam?.setVisible(false);
    this.paper?.setVisible(false);
    for (const [id, tw] of this.stillLoops) {
      const holder = this.stillHolders.get(id);
      if (holder) stopLoop(tw, holder);
    }
    this.stillLoops.clear();
    await new Promise((r) => setTimeout(r, config.revive.alive_delay_sec * 1000));
    this.startAlive();
  }

  /** 살아난 뒤: 장면 JSON의 alive 움직임 + 주인공·부기 숨쉬기 (동시에 움직이는 수는 config 상한까지) */
  private startAlive(): void {
    const max = config.perf.max_moving;
    const add = (
      holder: Phaser.GameObjects.Container,
      preset: string,
      spec: Record<string, unknown>,
    ) => {
      if (this.aliveLoops.length >= max) return;
      this.aliveLoops.push({ tw: startLoop(this.scene, holder, preset, spec), holder });
    };
    for (const a of this.host.alives()) add(a.holder, a.preset, a.spec);
    const { hero, boogi } = this.host.actors();
    if (hero) add(hero, 'breathe', {});
    if (boogi) add(boogi, 'bob', { amp_px: 8 });
  }

  private grow(b: Bloom, target: number, sec: number): Promise<void> {
    if (!this.bleed) return Promise.resolve();
    this.blooms.push(b);
    const g = this.bleed;
    return new Promise((resolve) => {
      this.scene.tweens.add({
        targets: b,
        r: target,
        duration: sec * 1000,
        ease: 'Sine.easeInOut',
        onUpdate: () => drawBlooms(g, this.blooms, config.revive.edge_softness),
        onComplete: () => resolve(),
      });
    });
  }

  destroy(): void {
    if (this.jitter) clearInterval(this.jitter);
    this.bleed?.destroy();
  }
}
