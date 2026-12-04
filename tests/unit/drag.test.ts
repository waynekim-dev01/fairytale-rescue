import { describe, expect, it } from 'vitest';
import { dropAction, hitName } from '../../src/logic/drag';

describe('끌어다 놓기: 놓은 자리 → 할 일 (기획안 v0.15 R6)', () => {
  it('대상 위 → 쓰기, 다른 물체 위 → 가방으로 + 그 물체 말랑', () => {
    expect(dropAction('carrot', { kind: 'object', id: 'mole_hole', role: 'target' }, true)).toEqual(
      { kind: 'use', target: 'mole_hole' },
    );
    expect(
      dropAction('carrot', { kind: 'object', id: 'sleepy_snail', role: 'prank' }, true),
    ).toEqual({ kind: 'return', bump: 'sleepy_snail' });
  });

  it('다른 도구 위 → 합치기 (합치기 단계가 아니면 가방으로), 자기 칸 → 탭', () => {
    expect(dropAction('glove', { kind: 'tool', id: 'scissors' }, true)).toEqual({
      kind: 'combine',
      with: 'scissors',
    });
    expect(dropAction('glove', { kind: 'tool', id: 'scissors' }, false)).toEqual({
      kind: 'return',
    });
    expect(dropAction('glove', { kind: 'tool', id: 'glove' }, true)).toEqual({ kind: 'tap' });
  });

  it('냄비 위 → 냄비에 넣기 (합치기 단계가 아니면 냄비만 말랑), 빈 곳 → 가방으로', () => {
    expect(dropAction('glove', { kind: 'pot' }, true)).toEqual({ kind: 'pot' });
    expect(dropAction('glove', { kind: 'pot' }, false)).toEqual({ kind: 'return', bump: 'pot' });
    expect(dropAction('glove', { kind: 'none' }, true)).toEqual({ kind: 'return' });
  });

  it('기록용 놓은 곳 이름', () => {
    expect(hitName({ kind: 'object', id: 'thorn_wall', role: 'target' })).toBe('thorn_wall');
    expect(hitName({ kind: 'tool', id: 'glove' })).toBe('glove');
    expect(hitName({ kind: 'pot' })).toBe('pot');
    expect(hitName({ kind: 'none' })).toBeNull();
  });
});
