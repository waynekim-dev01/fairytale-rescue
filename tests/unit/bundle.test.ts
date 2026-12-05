import { describe, expect, it } from 'vitest';
import { loadBundle } from '../../src/content/bundle';
import { LineBook } from '../../src/content/lines';
import type { LineRow } from '../../src/content/schema/tables';

describe('게임 안 콘텐츠 묶음', () => {
  const bundle = loadBundle();

  it('장면 파일을 자동으로 찾고 오류가 없다', () => {
    expect(bundle.errors).toEqual([]);
    const ids = bundle.scenes.map((s) => s.id);
    expect(ids).toContain('ch01_s2_thorns');
    expect(ids).toContain('ch01_s4_dragon');
    expect(ids).toContain('ch01_s5_dream');
  });

  it('자산 목록은 파일 이름이 곧 ID다', () => {
    expect(bundle.assets.get('char_boogi')?.kind).toBe('image');
    expect(bundle.assets.get('ch01_s2_bg')?.url).toMatch(/ch01_s2_bg/);
  });

  it('대사표를 읽는다', () => {
    expect(bundle.lines.resolve('vo_common_hint_3')[0]?.text).toBe(
      '부엉? 가방에서 뭔가 반짝반짝하네!',
    );
  });
});

describe('대사 고르기', () => {
  const row = (id: string): LineRow => ({
    id,
    scene: '1-2',
    situation: '힌트2',
    speaker: '부기',
    text: id,
    subtitle: id,
    emotion: '',
    speed: '보통',
    priority: '1',
    memo: '',
    file: 'x.csv',
    line: 2,
  });
  const book = new LineBook([row('vo_a_01'), row('vo_a_02'), row('vo_b'), row('vo_b_name')]);

  it('번호 없이 부르면 변형을 찾는다', () => {
    expect(book.resolve('vo_a').map((r) => r.id)).toEqual(['vo_a_01', 'vo_a_02']);
  });

  it('바로 전에 쓴 변형은 피한다', () => {
    const first = book.pick('vo_a', { random: () => 0 });
    const second = book.pick('vo_a', { random: () => 0 });
    expect(first?.id).not.toBe(second?.id);
  });

  it('이름을 모르면 이름 없는 대사, 알면 이름 대사', () => {
    expect(book.pick('vo_b')?.id).toBe('vo_b');
    expect(book.pick('vo_b', { hasName: true })?.id).toBe('vo_b_name');
  });
});
