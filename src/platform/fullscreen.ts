import type Phaser from 'phaser';

/**
 * 전체화면 켜기 + 가로 고정.
 * 브라우저는 사람이 화면을 누른 순간(pointerup 안)에만 전체화면을 허락하므로,
 * 반드시 터치 처리 안에서 부른다. 안 되면 조용히 넘어간다 (게임은 그대로 진행).
 */
export function enterFullscreen(scene: Phaser.Scene): void {
  try {
    if (!scene.scale.isFullscreen) scene.scale.startFullscreen();
  } catch {
    // 전체화면을 지원하지 않는 브라우저: 무시
  }
  const orientation = screen.orientation as ScreenOrientation & {
    lock?: (o: string) => Promise<void>;
  };
  orientation.lock?.('landscape').catch(() => {
    // 가로 고정을 지원하지 않거나 전체화면이 아니면 실패한다: 무시
  });
}
