import type Phaser from 'phaser';
import { config } from '../app/config';
import { type ParticleKind, particleAssetId } from './catalog';

/**
 * 파티클(반짝·꽃잎·물방울…) 터뜨리기 (설계안 9절).
 * 작은 그림 여러 개를 사방으로 날리며 흐리게 한다. 동시에 떠 있는 수는 config perf.max_particles까지.
 */
let alive = 0;

export function burst(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Layer,
  kind: ParticleKind,
  x: number,
  y: number,
  amount: 'few' | 'some' | 'many',
): void {
  const key = particleAssetId(kind);
  if (!scene.textures.exists(key)) return;
  const want = config.anim.particles[amount];
  const count = Math.max(0, Math.min(want, config.perf.max_particles - alive));
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const dist = 80 + Math.random() * 220;
    const img = scene.add
      .image(x, y, key)
      .setScale(0.5 + Math.random() * 0.6)
      .setAngle(Math.random() * 360)
      .setDepth(800);
    layer.add(img);
    alive++;
    scene.tweens.add({
      targets: img,
      x: x + Math.cos(angle) * dist,
      y: y + Math.sin(angle) * dist + (kind === 'droplet' || kind === 'petal' ? 120 : -40),
      angle: img.angle + (Math.random() - 0.5) * 180,
      alpha: 0,
      duration: 700 + Math.random() * 600,
      ease: 'Quad.easeOut',
      onComplete: () => {
        alive--;
        img.destroy();
      },
    });
  }
}
