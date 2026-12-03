import Phaser from 'phaser';
import { config } from './app/config';
import { BootScreen } from './screens/boot-screen';
import { EndScreen } from './screens/end-screen';
import { SceneScreen } from './screens/scene-screen';
import { StartScreen } from './screens/start-screen';

/**
 * 게임 시작점.
 * 2560×1600 기준으로 그리고, 실제 화면에는 16:10 비율을 지킨 채 맞춘다 (남는 곳은 검은 띠).
 * 화면 흐름: 불러오기 → 시작 → 장면 → 장면 끝 (설계안 5절)
 */
new Phaser.Game({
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
  banner: false,
  scene: [BootScreen, StartScreen, SceneScreen, EndScreen],
});
