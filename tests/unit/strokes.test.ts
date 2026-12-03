import { describe, expect, it } from 'vitest';
import { offsetLine, StrokeBook, smooth } from '../../src/logic/strokes';

const sky = { id: 'sky_anchor', a: { x: 700, y: 520 }, b: { x: 2000, y: 520 } };
const rules = { radius: 180, joinGapSec: 1.5, pointGap: 8 };

function draw(book: StrokeBook, pts: [number, number][], startSec: number, endSec: number) {
  const [first, ...rest] = pts;
  if (!first) throw new Error('빈 선');
  const { stroke, joined } = book.begin({ x: first[0], y: first[1] }, startSec);
  for (const [x, y] of rest) book.add(stroke, { x, y });
  return { stroke, joined, hit: book.end(stroke, endSec) };
}

describe('그린 선 장부 (draw_connect)', () => {
  it('양쪽 받침 영역 안에서 시작하고 끝나면 이어졌다 (모양은 상관없음)', () => {
    const book = new StrokeBook([sky], rules);
    const r = draw(
      book,
      [
        [760, 560],
        [1000, 200],
        [1400, 900],
        [1950, 480],
      ],
      0,
      2,
    );
    expect(r.hit).toBe('sky_anchor');
  });

  it('한쪽만 닿으면 안 이어짐', () => {
    const book = new StrokeBook([sky], rules);
    expect(
      draw(
        book,
        [
          [760, 560],
          [1500, 500],
        ],
        0,
        1,
      ).hit,
    ).toBeNull();
  });

  it('손을 뗐다가 1.5초 안에 끝 근처에서 다시 그리면 한 선으로 쳐서 이어진다', () => {
    const book = new StrokeBook([sky], rules);
    const first = draw(
      book,
      [
        [760, 560],
        [1300, 500],
      ],
      0,
      1,
    );
    expect(first.hit).toBeNull();
    const second = draw(
      book,
      [
        [1320, 510],
        [1980, 530],
      ],
      2,
      3,
    );
    expect(second.joined).toBe(true);
    expect(second.stroke).toBe(first.stroke);
    expect(second.hit).toBe('sky_anchor');
    expect(book.strokes).toHaveLength(1);
  });

  it('1.5초가 지나서 그리면 새 선', () => {
    const book = new StrokeBook([sky], rules);
    draw(
      book,
      [
        [760, 560],
        [1300, 500],
      ],
      0,
      1,
    );
    const second = draw(
      book,
      [
        [1320, 510],
        [1980, 530],
      ],
      2.6,
      3,
    );
    expect(second.joined).toBe(false);
    expect(second.hit).toBeNull();
    expect(book.strokes).toHaveLength(2);
  });

  it('너무 가까운 점은 건너뛴다', () => {
    const book = new StrokeBook([sky], rules);
    const { stroke } = book.begin({ x: 0, y: 0 }, 0);
    expect(book.add(stroke, { x: 3, y: 3 })).toBe(false);
    expect(book.add(stroke, { x: 20, y: 0 })).toBe(true);
    expect(stroke.points).toHaveLength(2);
  });

  it('부드럽게·옆으로 밀기: 끝점 유지, 가로선은 세로로 밀림', () => {
    const line = [
      { x: 0, y: 0 },
      { x: 10, y: 10 },
      { x: 20, y: 0 },
    ];
    const s = smooth(line);
    expect(s[0]).toEqual({ x: 0, y: 0 });
    expect(s[2]).toEqual({ x: 20, y: 0 });
    const flat = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ];
    expect(offsetLine(flat, 5)).toEqual([
      { x: 0, y: 5 },
      { x: 10, y: 5 },
    ]);
  });
});
