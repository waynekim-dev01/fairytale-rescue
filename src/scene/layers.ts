import type Phaser from 'phaser';

/**
 * 장면 화면의 두 층 (설계안 9절 멈춤↔살아남).
 * - stage: 동화책 그림 (배경·물체·주인공·부기·파티클) → 멈춘 동안 회색·종이 느낌이 씌워진다
 * - ui: 화면 부품 (가방·냄비·라벨·자막·버튼·터치 동그라미) → 늘 원래 색
 */
export interface Layers {
  stage: Phaser.GameObjects.Layer;
  ui: Phaser.GameObjects.Layer;
}

export function makeLayers(scene: Phaser.Scene): Layers {
  return { stage: scene.add.layer().setDepth(0), ui: scene.add.layer().setDepth(1000) };
}
