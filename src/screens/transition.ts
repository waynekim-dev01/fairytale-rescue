import type Phaser from 'phaser';
import { config } from '../app/config';
import { events } from '../app/events';

/**
 * 화면 전환 (기획안 v0.19, 설계안 5-4절): 책장 넘기기 · 짧게 흐려졌다 나타나기 · 바로.
 * 지금 화면을 사진으로 찍어 맨 위 "넘기는 종이" 화면(turn-screen.ts)에 넘기고, 다음 화면을 그 아래에서 시작한다.
 * 다음 화면은 afterTurn()을 기다린 뒤 흐름·첫 대사를 시작한다 (다 넘긴 뒤 rest_sec 쉬고).
 */
export type How = 'page-forward' | 'page-back' | 'fade' | 'cut';

export interface TurnData {
  key: string;
  kind: 'page' | 'fade';
  dir: 'forward' | 'back';
  onDone: () => void;
}

let busy = false;
let gate: Promise<void> = Promise.resolve();
let n = 0;

/** 시험 빌드에서만 전환 시간을 줄임 (config transition.test_time_scale) */
export function timeScale(): number {
  return import.meta.env.MODE === 'test' ? config.transition.test_time_scale : 1;
}

/** 지금 넘기는 중인가 (시험 손잡이 __ftr.turning) */
export function turning(): boolean {
  return busy;
}

/** 전환이 끝나고 쉬는 시간까지 지나면 (전환 없이 시작한 화면이면 바로) */
export function afterTurn(): Promise<void> {
  return gate;
}

/** from 화면에서 to 화면으로 (how: 책장 넘기기 앞·뒤, 흐려졌다 나타나기, 바로) */
export function changeScreen(
  from: Phaser.Scene,
  to: string,
  data: object | undefined,
  how: How,
): void {
  if (how === 'cut' || busy) {
    from.scene.start(to, data);
    return;
  }
  busy = true;
  // 사진을 찍는 동안 지금 화면 손가락은 받지 않음 (두 번 눌러 두 번 넘기지 않게)
  from.input.enabled = false;
  const kind = how === 'fade' ? 'fade' : 'page';
  const dir = how === 'page-back' ? 'back' : 'forward';
  let open: () => void = () => {};
  gate = new Promise<void>((r) => {
    open = r;
  });
  events.emit({ ev: 'transition', kind, dir, to, state: 'start' });
  const game = from.game;
  const done = () => {
    busy = false;
    events.emit({ ev: 'transition', kind, dir, to, state: 'end' });
    // 다 넘긴 뒤 조금 쉬고 첫 대사 (책장 넘기기만)
    const rest = kind === 'page' ? config.transition.rest_sec * timeScale() * 1000 : 0;
    window.setTimeout(open, rest);
  };
  game.renderer.snapshot((img) => {
    if (!(img instanceof HTMLImageElement)) {
      from.scene.start(to, data);
      done();
      return;
    }
    n += 1;
    const key = `turn_page_${n}`;
    game.textures.addImage(key, img);
    const turn: TurnData = { key, kind, dir, onDone: done };
    // 넘기는 종이 화면은 화면 목록 맨 끝이라 늘 맨 위에 그려진다
    game.scene.start('turn', turn);
    from.scene.start(to, data);
  });
}
