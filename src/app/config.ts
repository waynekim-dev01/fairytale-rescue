import rawConfig from '../../config/game.json5';
import { type GameConfig, parseGameConfig } from '../content/schema/config';

/** 게임 전체가 같이 쓰는 숫자 설정값. 켤 때 한 번 형식을 검사한다. */
export const config: GameConfig = parseGameConfig(rawConfig);

/** 화면 구석에 보여 줄 버전 글자, 예: "v0.1.0 · abc1234" */
export const versionLabel = `v${__APP_VERSION__} · ${__COMMIT__}`;
/** 기록·저장에 적는 버전 (예: 0.1.0+abc1234) */
export const appVersion = `${__APP_VERSION__}+${__COMMIT__}`;
