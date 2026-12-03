import Phaser from 'phaser';
import { config } from './app/config';
import { StartScreen } from './screens/start-screen';

/**
 * 게임 시작점.
 * 2560×1600 기준으로 그리고, 실제 화면에는 16:10 비율을 지킨 채 맞춘다 (남는 곳은 검은 띠).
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
  scene: [StartScreen],
});
