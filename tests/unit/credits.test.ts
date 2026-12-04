import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { VOICE_CREDIT } from '../../src/ui/credits';

describe('출처 표시 (타입캐스트 무료 플랜 — 필수)', () => {
  it('게임 시작 화면의 문구가 README.md 출처 단락과 똑같다', () => {
    const readme = readFileSync('README.md', 'utf8');
    for (const line of VOICE_CREDIT) expect(readme).toContain(line);
  });
});
