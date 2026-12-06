import Phaser from 'phaser';
import { config } from './app/config';
import { events, type GameEvent } from './app/events';
import { voice } from './app/voice';
import { setRandomSeed } from './logic/rng';
import { BootScreen } from './screens/boot-screen';
import { EndScreen } from './screens/end-screen';
import { MapScreen } from './screens/map-screen';
import { SceneScreen } from './screens/scene-screen';
import { StartScreen } from './screens/start-screen';
import { StoryScreen } from './screens/story-screen';
import { turning } from './screens/transition';
import { TurnScreen } from './screens/turn-screen';
import { type PlayLogger, startLogging } from './storage/play-log';
import { progress } from './storage/save';

/**
 * 게임 시작점.
 * 2560×1600 기준으로 그리고, 실제 화면에는 16:10 비율을 지킨 채 맞춘다 (남는 곳은 검은 띠).
 * 화면 흐름: 불러오기 → 시작 → 장면 → 장면 끝 (설계안 5절)
 */
const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#000000',
  width: config.screen.design_width,
  height: config.screen.design_height,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  input: { activePointers: 3 },
  // 시험 빌드만: 화면이 느려도 게임 시계가 실제 시계대로 가게 (설계안 9절 "시험할 때 주의" ⓒ)
  fps: { smoothStep: import.meta.env.MODE !== 'test' },
  banner: false,
  // 넘기는 종이(TurnScreen)는 맨 끝 = 늘 맨 위에 그려짐 (기획안 v0.19 책장 넘기기)
  scene: [BootScreen, StartScreen, StoryScreen, MapScreen, SceneScreen, EndScreen, TurnScreen],
});

// 플레이 기록 (지시서 8번): 사건을 받아 적어 기기에 저장
const logger = startLogging(game);

// 시험 손잡이: `vite build --mode test`로 만든 시험 빌드에서만 생긴다 (배포 빌드에는 없음, 설계안 12절)
if (import.meta.env.MODE === 'test') {
  // 무작위(미션 문제 등)를 늘 같은 순서로 — 시험이 매번 같은 길로 가게 (설계안 6-2절)
  setRandomSeed(1);
  // 사건마다 일어난 순간(페이지 시계 ms)을 붙여 둔다 — 시험이 늦게 알아채도 시각은 정확하게
  const log: (GameEvent & { _ms: number })[] = [];
  events.on((e) => log.push({ ...e, _ms: Math.round(performance.now()) }));
  (
    window as unknown as {
      __ftr: {
        game: Phaser.Game;
        log: (GameEvent & { _ms: number })[];
        logger: PlayLogger;
        voice: typeof voice;
        progress: typeof progress;
        turning: typeof turning;
      };
    }
  ).__ftr = { game, log, logger, voice, progress, turning };
}
