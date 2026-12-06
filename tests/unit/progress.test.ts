import { describe, expect, it } from 'vitest';
import { loadBundle } from '../../src/content/bundle';
import {
  clearDistance,
  emptyProgress,
  herePlace,
  hopRoute,
  nextAfterSolve,
  nextPlace,
  placeStates,
  recordSolve,
  stampCount,
  stamps,
  standPoint,
  stonePath,
  trailPoints,
} from '../../src/logic/progress';

const bundle = loadBundle();
const ch01 = bundle.chapters.find((c) => c.id === 'ch01');
const thorns = bundle.scenes.find((s) => s.id === 'ch01_s2_thorns');
const dragon = bundle.scenes.find((s) => s.id === 'ch01_s4_dragon');
if (!ch01 || !thorns || !dragon) throw new Error('시험 데이터가 없어요');
const places = ch01.map.places;
/**
 * 시험은 1-2·1-4 두 장면만 있는 지도로 한다 — 장면 파일이 늘어도(v0.18 1-1·1-3·1-5) 결과가 안 바뀌게.
 * (나머지 장소는 "그리는 중")
 */
const sceneFor = (no: number) => [thorns, dragon].find((s) => s.scene_no === no);

describe('찾은 방법 도장 (기획안 v0.12)', () => {
  it('정답·숨은 정답만 도장, 같은 방법은 한 번만, 처음 깬 때를 안다', () => {
    const pr = emptyProgress();
    expect(recordSolve(pr, thorns, 'ans_mole')).toEqual({ firstClear: true, newStamp: true });
    expect(recordSolve(pr, thorns, 'ans_mole')).toEqual({ firstClear: false, newStamp: false });
    expect(recordSolve(pr, thorns, 'sil_carrot_thorns')).toEqual({
      firstClear: false,
      newStamp: false,
    });
    expect(recordSolve(pr, thorns, 'ans_bandage')).toEqual({ firstClear: false, newStamp: true });
    expect(pr.scenes.ch01_s2_thorns).toEqual({ cleared: true, found: ['ans_mole', 'ans_bandage'] });
  });

  it('칸: 정답 3칸은 찾은 순서대로, 숨은 정답 1칸은 따로', () => {
    const pr = emptyProgress();
    recordSolve(pr, thorns, 'ans_bandage');
    recordSolve(pr, thorns, 'ans_cut');
    expect(stamps(pr, thorns)).toEqual({
      regular: ['ans_cut', null, null],
      hidden: ['ans_bandage'],
    });
    expect(stampCount(pr, thorns)).toEqual({ got: 2, all: 4 });
  });
});

describe('지도 장소 상태와 다음 장소', () => {
  it('장면 파일이 없는 곳은 그리는 중, 1-2·1-4만 열림 (순서 열기 꺼짐)', () => {
    const st = placeStates(places, sceneFor, emptyProgress(), false);
    expect([...st.entries()]).toEqual([
      [1, 'drawing'],
      [2, 'open'],
      [3, 'drawing'],
      [4, 'open'],
      [5, 'drawing'],
    ]);
  });

  it('순서 열기를 켜면 앞 장소를 못 깬 곳은 잠김', () => {
    const pr = emptyProgress();
    const st = placeStates(places, sceneFor, pr, true);
    expect(st.get(2)).toBe('locked'); // 1-1이 아직 없어서(그리는 중) 못 깸
    expect(st.get(4)).toBe('locked');
  });

  it('순서 열기: 앞 장소를 "모두" 깨야 열림 — 옛 저장에서 1-2·1-4만 깼어도 1-3·1-5는 잠김 (v0.18)', () => {
    const all = (no: number) =>
      bundle.scenes.find((x) => x.chapter === 'ch01' && x.scene_no === no);
    const pr = emptyProgress();
    let st = placeStates(places, all, pr, true);
    expect([...st.values()]).toEqual(['open', 'locked', 'locked', 'locked', 'locked']);
    recordSolve(pr, thorns, 'ans_mole');
    recordSolve(pr, dragon, 'ans_snow');
    st = placeStates(places, all, pr, true);
    expect([...st.entries()]).toEqual([
      [1, 'open'],
      [2, 'cleared'],
      [3, 'locked'],
      [4, 'cleared'],
      [5, 'locked'],
    ]);
    // 1-1·1-3까지 깨면 1-5가 열림
    for (const id of ['ch01_s1_gate', 'ch01_s3_wheel'])
      pr.scenes[id] = { cleared: true, found: [] };
    expect(placeStates(places, all, pr, true).get(5)).toBe('open');
  });

  it('깬 곳은 깸, 다음 장소는 안 깬 첫 열린 곳 → 다 깼으면 도장이 덜 찬 곳', () => {
    const pr = emptyProgress();
    expect(nextPlace(placeStates(places, sceneFor, pr, false), sceneFor, pr)).toBe(2);
    recordSolve(pr, thorns, 'ans_mole');
    let st = placeStates(places, sceneFor, pr, false);
    expect(st.get(2)).toBe('cleared');
    expect(nextPlace(st, sceneFor, pr)).toBe(4);
    recordSolve(pr, dragon, 'ans_snow');
    recordSolve(pr, dragon, 'ans_cake');
    st = placeStates(places, sceneFor, pr, false);
    expect(nextPlace(st, sceneFor, pr)).toBe(2); // 1-2 도장 1개 < 1-4 도장 2개
  });

  it('구조대원 자리: 저장된 곳 → 없거나 못 가는 곳이면 첫 열린 곳', () => {
    const st = placeStates(places, sceneFor, emptyProgress(), false);
    expect(herePlace(st, undefined)).toBe(2);
    expect(herePlace(st, 4)).toBe(4);
    expect(herePlace(st, 3)).toBe(2); // 3은 그리는 중
  });
});

describe('장면 끝 대사: 깬 뒤 다음에 반짝일 장소 (PR-A2)', () => {
  it('처음 1-2를 깨면 다음은 1-4 (1-3은 아직 그리는 중), 진행은 그대로', () => {
    const pr = emptyProgress();
    expect(nextAfterSolve(places, sceneFor, pr, thorns, 'ans_mole', false)).toBe(4);
    expect(pr.scenes).toEqual({});
  });
  it('1-4를 이미 깼으면 도장이 덜 찬 곳 — 1-2가 1-4보다 적으면 1-2 자신', () => {
    const pr = emptyProgress();
    recordSolve(pr, dragon, 'ans_snow');
    recordSolve(pr, dragon, 'ans_cake');
    expect(nextAfterSolve(places, sceneFor, pr, thorns, 'ans_mole', false)).toBe(2);
  });
  it('1-4를 깨면 1-5는 그리는 중이라 다음은 1-2', () => {
    const pr = emptyProgress();
    expect(nextAfterSolve(places, sceneFor, pr, dragon, 'ans_snow', false)).toBe(2);
  });
});

describe('성 쪽 물감 길 (PR-A2)', () => {
  it('깬 비율만큼만 성 쪽으로, 장소 자리는 비움', () => {
    const from = { x: 0, y: 1000 };
    const castle = { x: 0, y: 0 };
    expect(trailPoints(from, castle, 0, 100)).toEqual([]);
    const half = trailPoints(from, castle, 0.5, 100, 150);
    expect(half.map((p) => p.y)).toEqual([850, 750, 650, 550]);
    expect(trailPoints(from, castle, 1, 250).at(-1)).toEqual({ x: 0, y: 0 });
  });
});

describe('징검돌과 깡충깡충 길', () => {
  const clear = { top: 70, bottom: 95, side: 20, stone: 30 };
  const stones = stonePath(places, 85, 18, clear);

  it('이웃한 장소 사이마다 징검돌이 있고, 장소 그림 위에는 없다', () => {
    expect(stones).toHaveLength(4);
    for (const seg of stones) expect(seg.length).toBeGreaterThan(0);
    const a = places[0];
    const first = stones[0]?.[0];
    if (!a || !first) throw new Error('없음');
    expect(Math.hypot(first.x - a.x, first.y - a.y)).toBeGreaterThan(Math.min(a.w, a.h) / 2);
  });

  it('돌은 장소 상자 + 이름표(위)·도장 칸(아래)을 피한다 (PR-A2)', () => {
    for (const [i, seg] of stones.entries()) {
      for (const st of seg) {
        for (const pl of places) {
          const inside =
            Math.abs(st.x - pl.x) < pl.w / 2 + clear.side &&
            st.y > pl.y - pl.h / 2 - clear.top &&
            st.y < pl.y + pl.h / 2 + clear.bottom;
          expect(inside, `${i}번째 길의 돌 (${st.x}, ${st.y})이 장소 ${pl.scene_no} 위`).toBe(
            false,
          );
        }
      }
    }
    // 아래로 가면 도장 칸까지, 위로 가면 이름표까지
    const box = { w: 300, h: 250 };
    expect(clearDistance(box, 0, 1, clear)).toBe(125 + 95 + 30);
    expect(clearDistance(box, 0, -1, clear)).toBe(125 + 70 + 30);
    expect(clearDistance(box, 1, 0, clear)).toBe(150 + 20 + 30);
  });

  it('1-2 → 1-4: 지나는 돌만 밟고(1-3은 건너뜀) 1-4 앞에서 끝, 최대 횟수로 줄임', () => {
    const full = hopRoute(places, stones, 2, 4, 1000);
    const to = places.find((p) => p.scene_no === 4);
    if (!to) throw new Error('없음');
    expect(full.at(-1)).toEqual(standPoint(to));
    expect(full.length).toBe((stones[1]?.length ?? 0) + (stones[2]?.length ?? 0) + 1);
    expect(full.length).toBeGreaterThan(4);
    const short = hopRoute(places, stones, 2, 4, 4);
    expect(short).toHaveLength(4);
    expect(short.at(-1)).toEqual(standPoint(to));
  });

  it('거꾸로(1-4 → 1-2)와 제자리', () => {
    const back = hopRoute(places, stones, 4, 2, 1000);
    const to = places.find((p) => p.scene_no === 2);
    if (!to) throw new Error('없음');
    expect(back.at(-1)).toEqual(standPoint(to));
    expect(hopRoute(places, stones, 2, 2, 8)).toEqual([standPoint(to)]);
  });
});
