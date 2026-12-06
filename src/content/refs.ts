import { isNumberMission, type Mission, type Scene } from './schema/scene';

/**
 * 조작 내용 칸(장면 JSON steps의 interactions)이 부르는 그림·대사 (Phaser·Vite 없음).
 * 게임의 미리 불러오기(bundle.ts)와 check-content(D1·D2·D7)가 같이 쓴다.
 */
/** 조작 내용 칸이 부르는 그림 (깬 사람 그림, 스티커 …, v0.18) — 미리 불러오기와 check-content D1이 같이 씀 */
export function useImageRefs(scene: Scene): { id: string; what: string }[] {
  const out: { id: string; what: string }[] = [];
  for (const [stepId, st] of Object.entries(scene.steps)) {
    for (const u of st.interactions) {
      const what = `단계 ${stepId} ${u.type}`;
      if (Array.isArray(u.wake))
        for (const w of u.wake) {
          const awake = (w as { awake?: unknown }).awake;
          if (typeof awake === 'string') out.push({ id: awake, what });
        }
      for (const key of ['stickers', 'silly'] as const) {
        const list = u[key];
        if (Array.isArray(list))
          for (const id of list) if (typeof id === 'string') out.push({ id, what });
      }
    }
  }
  return out;
}

/** 조작 내용 칸이 부르는 대사 (v0.15~v0.18) — check-content D2·D7이 씀 */
export function useLineRefs(scene: Scene): { id: string; what: string }[] {
  const out: { id: string; what: string }[] = [];
  const one = (v: unknown, what: string) => {
    if (typeof v === 'string') out.push({ id: v, what });
  };
  for (const [stepId, st] of Object.entries(scene.steps)) {
    for (const u of st.interactions) {
      const what = `단계 ${stepId} ${u.type}`;
      for (const key of [
        'line',
        'help_line',
        'less_line',
        'smile_line',
        'giggle_line',
        'demo_line',
        'thanks_line',
        'silly_line',
        'drag_line',
      ])
        one(u[key], `${what} ${key}`);
      for (const key of ['ask', 'more']) {
        const m = u[key];
        if (m && typeof m === 'object') for (const v of Object.values(m)) one(v, `${what} ${key}`);
      }
      if (Array.isArray(u.parts)) for (const p of u.parts) one(p, `${what} 주문`);
    }
  }
  return out;
}

/** 미션이 부르는 그림 (숫자 미션은 세는 물건, 고르기 미션은 고를 것들, v0.18) */
export function missionImageRefs(m: Mission): { id: string; what: string }[] {
  if (isNumberMission(m)) return [{ id: m.item, what: `미션 ${m.id} 물건` }];
  return m.choices.map((c) => ({ id: c.img, what: `미션 ${m.id} 고를 것 ${c.id}` }));
}

/** 미션이 부르는 대사 (숫자 미션은 문제·정답, 고르기 미션은 고를 것마다 묻기·정답) */
export function missionLineRefs(m: Mission): { id: string; what: string }[] {
  if (isNumberMission(m))
    return [
      ...m.problems.map((q, i) => ({ id: q.line, what: `미션 ${m.id} 문제 ${i + 1}` })),
      ...Object.entries(m.right).map(([n, id]) => ({ id, what: `미션 ${m.id} 정답 ${n}` })),
    ];
  return m.choices.flatMap((c) => [
    { id: c.ask, what: `미션 ${m.id} ${c.id} 묻기` },
    { id: c.right, what: `미션 ${m.id} ${c.id} 정답` },
  ]);
}
