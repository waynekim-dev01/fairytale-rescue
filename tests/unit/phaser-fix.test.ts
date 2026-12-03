import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { phaserTextureIdFix } from '../../vite.config';

type Transform = (code: string, id: string) => { code: string } | null;

describe('Phaser 그림 고르기 셰이더 고침 (설계안 9절)', () => {
  const transform = phaserTextureIdFix().transform as unknown as Transform;

  it('지금 설치된 Phaser에 고칠 글자가 있고, 고치면 정확히-같음(==) 비교가 사라진다', () => {
    const id = 'node_modules/phaser/dist/phaser.esm.js';
    const code = readFileSync(id, 'utf8');
    const out = transform(code, id);
    expect(out).not.toBeNull();
    expect(out?.code).not.toContain('outTexDatum == float(INDEX)');
    expect(out?.code).toContain('abs(outTexDatum - float(INDEX)) < 0.5');
  });

  it('Phaser가 아닌 파일은 건드리지 않는다', () => {
    expect(transform('outTexDatum == 0.0 ELSE_TEX_CASE', 'src/main.ts')).toBeNull();
  });

  it('Phaser 셰이더 모양이 바뀌면 빌드를 멈춘다', () => {
    expect(() => transform('ELSE_TEX_CASE something else', 'node_modules/phaser/x.js')).toThrow(
      /셰이더/,
    );
  });
});
