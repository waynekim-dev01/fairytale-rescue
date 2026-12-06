import { describe, expect, it } from 'vitest';
import { speakableText } from '../../src/audio/device-voice';
import { showsSubtitle } from '../../src/audio/voice';

describe('기기 음성에 넘길 글 다듬기', () => {
  it('물결표는 빼고(“물결”로 읽지 않게), 말줄임표는 쉼표로', () => {
    expect(speakableText('손가락으로 쭉~ 그려볼래?')).toBe('손가락으로 쭉 그려볼래?');
    expect(speakableText('아작아작… 덤불이 트림했어!')).toBe('아작아작, 덤불이 트림했어!');
  });
});

describe('자막은 소리를 못 낼 때만 (기획안 v0.19)', () => {
  it('기본(소리 없을 때만): 파일·기기 음성이면 자막 없음, 자막만일 때만 자막', () => {
    expect(showsSubtitle('fallback_only', 'file')).toBe(false);
    expect(showsSubtitle('fallback_only', 'device_voice')).toBe(false);
    expect(showsSubtitle('fallback_only', 'subtitle_only')).toBe(true);
  });
  it('늘: 어디서 나와도 자막 (형이 대사를 확인할 때)', () => {
    expect(showsSubtitle('always', 'file')).toBe(true);
    expect(showsSubtitle('always', 'device_voice')).toBe(true);
    expect(showsSubtitle('always', 'subtitle_only')).toBe(true);
  });
});
