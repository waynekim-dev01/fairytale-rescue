import type { ChoiceMission, NumberMission } from '../content/schema/scene';
import { pickIndex, type Rand } from './rng';

/**
 * 학습 미션 (기획안 7장 학습, 지시서 "숫자 돌 1~9. 틀려도 진행되고 부기가 같이 센다"). Phaser 없음.
 * - 덧셈(a + b): 물건 a개 무리와 b개 무리를 보여 주고 "모두 몇 개?"
 * - 뺄셈(a − b): 물건 a개 중 b개를 흐리게(막음·사라짐) 보여 주고 "몇 개 남았지?"
 * - 답은 숫자 돌을 톡. 맞으면 반짝, 정해진 횟수만큼 틀리면 부기가 물건을 하나씩 짚으며 같이 세고 그대로 진행
 * - 미션 셔플 (기획안 v0.13): 문제 목록 중 하나를 무작위로, 바로 전에 낸 문제는 빼고
 */
export interface MissionQ {
  kind: 'add' | 'sub';
  a: number;
  b: number;
}

/** 이번 판에 낼 문제 */
export interface MissionQuestion extends MissionQ {
  /** 문제 목록에서 몇 번째 (저장해서 다음 판에 뺌) */
  index: number;
  line: string;
  answer: number;
}

export function missionAnswer(m: MissionQ): number {
  return m.kind === 'add' ? m.a + m.b : m.a - m.b;
}

/** 저장 열쇠: "장면ID/미션ID" */
export function missionKey(sceneId: string, missionId: string): string {
  return `${sceneId}/${missionId}`;
}

/** 문제 고르기: 바로 전 문제(last)는 빼고 무작위 */
export function pickQuestion(
  m: Pick<NumberMission, 'kind' | 'problems'>,
  last: number | undefined,
  random: Rand,
): MissionQuestion {
  const index = pickIndex(m.problems.length, last, random);
  const p = m.problems[index] ?? m.problems[0];
  if (!p) throw new Error('미션에 문제가 없어요');
  const q = { kind: m.kind, a: p.a, b: p.b };
  return { ...q, index, line: p.line, answer: missionAnswer(q) };
}

/** 화면에 놓을 물건: 무리별 개수, 흐리게 할 개수(뺄셈에서 앞쪽 b개) */
export function missionLayout(m: MissionQ): {
  groups: number[];
  faded: number;
} {
  return m.kind === 'add' ? { groups: [m.a, m.b], faded: 0 } : { groups: [m.a], faded: m.b };
}

/** 같이 셀 때 짚을 물건 순서 (전체 물건 번호). 덧셈은 모두, 뺄셈은 흐리지 않은 것만 */
export function countTargets(m: MissionQ): number[] {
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

/** 고르기 미션 (v0.18 1-1 모양·1-3 색): 이번에 물을 것 — 바로 전에 물은 것(last)은 빼고 무작위 */
export function pickChoice(
  m: Pick<ChoiceMission, 'choices'>,
  last: number | undefined,
  random: Rand,
): { index: number; choice: ChoiceMission['choices'][number] } {
  const index = pickIndex(m.choices.length, last, random);
  const choice = m.choices[index] ?? m.choices[0];
  if (!choice) throw new Error('미션에 고를 것이 없어요');
  return { index, choice };
}
