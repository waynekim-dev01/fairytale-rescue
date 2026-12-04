import type Phaser from 'phaser';
import { config } from '../app/config';
import { voice } from '../app/voice';

/**
 * 그림 버튼 (그림 3차): 부기가 무엇을 하는지 말로 알려 준 뒤 넘어간다 (형 결정 2026-12-04).
 * 말이 끝나거나 config ui.button_say_max_sec가 지나면 go — 대사가 빠지면(정답 대사 중 등) 바로.
 * 여러 번 눌러도 한 번만 넘어간다.
 */
export function sayThenGo(scene: Phaser.Scene, lineId: string, go: () => void): () => void {
  let leaving = false;
  return () => {
    if (leaving) return;
    leaving = true;
    const maxMs = config.ui.button_say_max_sec * 1000;
    void Promise.race([
      voice.say(lineId, 2),
      new Promise<void>((resolve) => {
        scene.time.delayedCall(maxMs, () => resolve());
      }),
    ]).then(() => {
      if (scene.scene.isActive()) go();
    });
  };
}
