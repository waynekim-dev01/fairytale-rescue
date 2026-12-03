import { describe, expect, it } from 'vitest';
import { cutTweens, takeTurn, tweenAsync } from '../../src/motion/tween';

/** Phaser 없이 흉내: add는 설정만 받아 두고, killTweensOf는 Phaser처럼 알림 없이 지운다 */
function fakeScene() {
  const added: { onComplete?: () => void }[] = [];
  return {
    added,
    tweens: {
      add: (cfg: { onComplete?: () => void }) => {
        added.push(cfg);
        return cfg;
      },
      killTweensOf: () => undefined,
    },
  };
}

describe('기다릴 수 있는 움직임 (게임이 "연출 중"에 갇히지 않게)', () => {
  it('끝까지 가면 끝난다', async () => {
    const scene = fakeScene();
    const target = {};
    const p = tweenAsync(scene as never, { targets: target });
    scene.added[0]?.onComplete?.();
    await expect(p).resolves.toBeUndefined();
  });

  it('같은 대상에 새 움직임이 들어와 앞 움직임을 지워도, 앞 움직임을 기다리던 쪽은 계속 간다', async () => {
    const scene = fakeScene();
    const target = {};
    const first = tweenAsync(scene as never, { targets: target });
    cutTweens(scene as never, target); // Phaser killTweensOf는 알림을 안 보내지만
    await expect(first).resolves.toBeUndefined(); // 여기서 약속을 지켜 준다
  });

  it('끊긴 쪽은 자기 차례가 아님을 안다', () => {
    const target = {};
    const a = takeTurn(target);
    expect(a()).toBe(true);
    const b = takeTurn(target);
    expect(a()).toBe(false);
    expect(b()).toBe(true);
  });
});
