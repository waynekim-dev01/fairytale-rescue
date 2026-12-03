import type Phaser from 'phaser';

/**
 * 기다릴 수 있는 움직임 (트윈).
 *
 * [팩트] Phaser는 `killTweensOf`로 움직임을 지울 때 destroy()만 하고 "끝"·"멈춤" 알림을 보내지 않는다
 * (phaser/src/tweens/TweenManager.js killTweensOf → tween.destroy(), 알림은 stop()에만 있음).
 * 그래서 지워진 움직임을 기다리던 연출이 영원히 안 끝나고 게임이 "연출 중"에 갇혔다 (13단계에서 발견).
 * → 움직임을 지울 때는 꼭 cutTweens로: 그 대상을 기다리던 약속을 먼저 지켜 주고 지운다.
 */
type Finish = () => void;
const waiting = new WeakMap<object, Set<Finish>>();

type Cfg = Phaser.Types.Tweens.TweenBuilderConfig & { targets: object };

/** 끝나거나, 멈추거나, cutTweens로 끊기면 resolve */
export function tweenAsync(scene: Pick<Phaser.Scene, 'tweens'>, cfg: Cfg): Promise<void> {
  return new Promise((resolve) => {
    const target = cfg.targets;
    let done = false;
    const finish: Finish = () => {
      if (done) return;
      done = true;
      waiting.get(target)?.delete(finish);
      resolve();
    };
    let set = waiting.get(target);
    if (!set) {
      set = new Set();
      waiting.set(target, set);
    }
    set.add(finish);
    scene.tweens.add({ ...cfg, onComplete: finish, onStop: finish });
  });
}

/** 대상의 움직임을 모두 지운다. 그 움직임을 기다리던 쪽은 "끝난 것"으로 계속 간다 */
export function cutTweens(scene: Pick<Phaser.Scene, 'tweens'>, target: object): void {
  const set = waiting.get(target);
  if (set) for (const finish of [...set]) finish();
  scene.tweens.killTweensOf(target);
}

/** 대상마다 "지금 움직이는 차례" 번호 — 끊긴 쪽이 이어서 움직이지 않게 */
const turns = new WeakMap<object, number>();

export function takeTurn(target: object): () => boolean {
  const mine = (turns.get(target) ?? 0) + 1;
  turns.set(target, mine);
  return () => turns.get(target) === mine;
}
