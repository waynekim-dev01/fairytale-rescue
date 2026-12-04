import Phaser from 'phaser';
import { config } from '../app/config';
import { theme } from './theme';

/** 누른 자리에 퍼지는 동그라미 (빈 곳을 눌러도 반응 — "모든 입력에 무언가 반응") */
export function ripple(
  scene: Phaser.Scene,
  x: number,
  y: number,
  layer?: Phaser.GameObjects.Layer,
): void {
  const ui = config.ui;
  const circle = scene.add.circle(x, y, ui.tap_ripple_px / 2, 0xffffff, 0.6).setDepth(10_000);
  layer?.add(circle);
  scene.tweens.add({
    targets: circle,
    scale: 2,
    alpha: 0,
    duration: ui.tap_ripple_sec * 1000,
    ease: 'Quad.easeOut',
    onComplete: () => circle.destroy(),
  });
}

/** 임시 그림 라벨 글자 (한글 이름). 그림 파일에 굽지 않고 화면 위에 띄운다. */
export function labelText(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string,
): Phaser.GameObjects.Text {
  return scene.add
    .text(x, y, text, {
      fontFamily: theme.font,
      fontSize: `${config.ui.label_font_px}px`,
      color: theme.labelText,
      stroke: theme.labelStroke,
      strokeThickness: Math.round(config.ui.label_font_px / 4),
    })
    .setOrigin(0.5, 1);
}

/** 둥근 네모 버튼 (글자). 누르면 onTap. */
export function textButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  text: string,
  fontPx: number,
  onTap: () => void,
  color: number = theme.button,
): Phaser.GameObjects.Container {
  const g = scene.add.graphics();
  g.fillStyle(color, 1).fillRoundedRect(-w / 2, -h / 2, w, h, h * 0.25);
  g.lineStyle(6, theme.buttonLine, 1).strokeRoundedRect(-w / 2, -h / 2, w, h, h * 0.25);
  const t = scene.add
    .text(0, 0, text, { fontFamily: theme.font, fontSize: `${fontPx}px`, color: theme.ink })
    .setOrigin(0.5);
  const c = scene.add.container(x, y, [g, t]).setSize(w, h);
  // 묶음(Container)의 터치 영역은 왼쪽 위가 (0, 0)이다
  c.setInteractive(new Phaser.Geom.Rectangle(0, 0, w, h), Phaser.Geom.Rectangle.Contains);
  c.on('pointerup', () => {
    scene.tweens.add({ targets: c, scale: 0.92, duration: 80, yoyo: true });
    onTap();
  });
  return c;
}

/**
 * 그림 버튼 (그림 3차): 둥근 그림 + (있으면) 아래 작은 글자. 터치 영역은 그림보다 넓게(config touch).
 * 누르면 살짝 눌렸다 돌아오고 onTap.
 */
export function imageButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  size: number,
  key: string,
  onTap: () => void,
  caption?: { text: string; fontPx: number },
): Phaser.GameObjects.Container {
  const img = scene.add
    .image(0, 0, ensureTexture(scene, key, size, size))
    .setDisplaySize(size, size);
  const parts: Phaser.GameObjects.GameObject[] = [img];
  if (caption) {
    parts.push(
      scene.add
        .text(0, size / 2 + 8, caption.text, {
          fontFamily: theme.font,
          fontSize: `${caption.fontPx}px`,
          fontStyle: 'bold',
          color: theme.ink,
          stroke: '#ffffff',
          strokeThickness: 8,
        })
        .setOrigin(0.5, 0),
    );
  }
  const hit = Math.max(size * config.touch.hit_scale, config.touch.min_hit_px);
  const c = scene.add.container(x, y, parts).setSize(hit, hit);
  c.setInteractive(new Phaser.Geom.Rectangle(0, 0, hit, hit), Phaser.Geom.Rectangle.Contains);
  // 장면의 그리기·연타 같은 조작이 이 버튼을 누른 손가락을 받지 않게 (controller가 봄)
  c.setData('uiButton', true);
  // 이 버튼에서 누르기 시작한 손가락만 받는다 — 끌던 도구를 버튼 위에 놓아도 안 눌림 (v0.15)
  const armed = new Set<number>();
  c.on('pointerdown', (p: Phaser.Input.Pointer) => armed.add(p.id));
  c.on('pointerup', (p: Phaser.Input.Pointer) => {
    if (!armed.delete(p.id)) return;
    scene.tweens.add({ targets: c, scale: 0.9, duration: 90, yoyo: true });
    onTap();
  });
  c.on('pointerout', (p: Phaser.Input.Pointer) => armed.delete(p.id));
  return c;
}

/** 그림 파일이 없을 때 (check-content가 막지만 혹시 몰라) 회색 네모로 대신한다. */
export function ensureTexture(scene: Phaser.Scene, key: string, w = 200, h = 200): string {
  if (scene.textures.exists(key)) return key;
  const fallback = `missing_${w}x${h}`;
  if (!scene.textures.exists(fallback)) {
    const g = scene.make.graphics({}, false);
    g.fillStyle(0xcccccc, 1).fillRoundedRect(0, 0, w, h, 24);
    g.generateTexture(fallback, w, h);
    g.destroy();
  }
  return fallback;
}
