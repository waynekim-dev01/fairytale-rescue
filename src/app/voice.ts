import { DeviceVoice } from '../audio/device-voice';
import { VoicePlayer } from '../audio/voice';
import { devState } from '../dev/dev-state';
import { config } from './config';
import { content } from './content';

/** 게임 전체가 같이 쓰는 대사 재생기 (장면마다 자막 자리만 바꿔 끼운다) */
export const deviceVoice = new DeviceVoice(config.voice.lang);
export const voice = new VoicePlayer(
  content.lines,
  content.assets,
  deviceVoice,
  config,
  // 자막은 소리를 못 낼 때만, 형 메뉴에서 "늘"로 (기획안 v0.19)
  () => devState.subtitleMode,
);
