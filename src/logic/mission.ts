import type { Mission } from '../content/schema/scene';

/**
 * 학습 미션 (기획안 7장 학습, 지시서 "숫자 돌 1~9. 틀려도 진행되고 부기가 같이 센다"). Phaser 없음.
 * - 덧셈(a + b): 물건 a개 무리와 b개 무리를 보여 주고 "모두 몇 개?"
 * - 뺄셈(a − b): 물건 a개 중 b개를 흐리게(막음·사라짐) 보여 주고 "몇 개 남았지?"
 * - 답은 숫자 돌을 톡. 맞으면 반짝, 정해진 횟수만큼 틀리면 부기가 물건을 하나씩 짚으며 같이 세고 그대로 진행
 */
export function missionAnswer(m: Pick<Mission, 'kind' | 'a' | 'b'>): number {
  return m.kind === 'add' ? m.a + m.b : m.a - m.b;
}

/** 화면에 놓을 물건: 무리별 개수, 흐리게 할 개수(뺄셈에서 앞쪽 b개) */
export function missionLayout(m: Pick<Mission, 'kind' | 'a' | 'b'>): {
  groups: number[];
  faded: number;
} {
  return m.kind === 'add' ? { groups: [m.a, m.b], faded: 0 } : { groups: [m.a], faded: m.b };
}

/** 같이 셀 때 짚을 물건 순서 (전체 물건 번호). 덧셈은 모두, 뺄셈은 흐리지 않은 것만 */
export function countTargets(m: Pick<Mission, 'kind' | 'a' | 'b'>): number[] {
  const { groups, faded } = missionLayout(m);
  const total = groups.reduce((s, n) => s + n, 0);
  return Array.from({ length: total }, (_, i) => i).filter((i) => i >= faded);
}

export type MissionStep = 'right' | 'count_together' | 'try_again';

/** 숫자 돌을 고를 때마다 결과. 틀린 횟수가 기준에 닿으면 같이 세기 (그 뒤엔 진행) */
export class MissionTry {
  private wrong = 0;

  constructor(
    readonly answer: number,
    private readonly wrongBeforeCount: number,
  ) {}

  pick(n: number): MissionStep {
    if (n === this.answer) return 'right';
    this.wrong += 1;
    return this.wrong >= this.wrongBeforeCount ? 'count_together' : 'try_again';
  }
}
