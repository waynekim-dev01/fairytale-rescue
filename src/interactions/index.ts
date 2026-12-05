import { drawConnect } from './draw-connect';
import { numberCards } from './number-cards';
import { placeSticker } from './place-sticker';
import { spell } from './spell';
import { tapGo } from './tap-go';
import { tapMash } from './tap-mash';
import { tiltRoll } from './tilt-roll';
import type { PluginFactory } from './types';

/**
 * 조작 플러그인 등록표 (설계안 4절). 새 조작 = 파일 하나 + 여기 한 줄.
 * - 'core': 장면 진행자(controller)가 직접 처리하는 기본 조작 (도구 쓰기·뚝딱 냄비)
 * - 등록이 없는 조작은 아직 엔진에 없는 것 (check-content D5가 장면에서 막는다)
 */
export const PLUGINS: Record<string, PluginFactory | 'core'> = {
  tool_use: 'core',
  combine: 'core',
  draw_connect: drawConnect,
  tap_mash: tapMash,
  number_cards: numberCards,
  tap_go: tapGo,
  place_sticker: placeSticker,
  spell,
  tilt_roll: tiltRoll,
};
