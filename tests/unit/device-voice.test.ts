import { describe, expect, it } from 'vitest';
import { speakableText } from '../../src/audio/device-voice';

describe('기기 음성에 넘길 글 다듬기', () => {
  it('물결표는 빼고(“물결”로 읽지 않게), 말줄임표는 쉼표로', () => {
    expect(speakableText('손가락으로 쭉~ 그려볼래?')).toBe('손가락으로 쭉 그려볼래?');
    expect(speakableText('아작아작… 덤불이 트림했어!')).toBe('아작아작, 덤불이 트림했어!');
  });
});
