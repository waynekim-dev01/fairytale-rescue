/**
 * 장면 순서 진행자 (설계안 5절). Phaser를 모른다 — 시험할 수 있게.
 *
 * 장면 JSON의 flow 목록을 차례로 돈다:
 *   line:<이름>   → 장면 lines의 대사
 *   play:<단계>   → 놀이 단계 (조작이 끝나거나 정답이 나올 때까지)
 *   mission:<id>  → 학습 미션
 *   revive        → 색과 움직임이 돌아옴
 *   anim:<연출>   → 연출 하나 (PR-A2)
 *   outro_next    → 지도에서 다음에 반짝일 장소에 맞춘 끝 대사 (PR-A2)
 * 칸 끝에 ?first(처음 할 때만) / ?replay(다시 할 때만)를 붙일 수 있다 (PR-A2, 형 결정 2026-12-04).
 * 엔진은 순서를 모르고 목록대로만 돈다.
 *
 * 같은 장면을 다시 하면 첫 놀이 전의 대사(도착·이유·문제 설명)를 건너뛰고
 * 공용 "다시 하기" 대사 하나로 바꾼다 (기획안 4장).
 */
export interface FlowHandlers {
  line(name: string): Promise<void>;
  play(stepId: string): Promise<void>;
  mission(missionId: string): Promise<void>;
  revive(): Promise<void>;
  anim(animId: string): Promise<void>;
  outroNext(): Promise<void>;
  replayGreeting(): Promise<void>;
}

export interface FlowOptions {
  replay: boolean;
  /** 장면을 떠나면 true를 돌려준다 → 남은 칸은 하지 않음 */
  stopped?: () => boolean;
}

export type FlowWhen = 'always' | 'first' | 'replay';

/** "line:witch_sad?first" → { kind: 'line', name: 'witch_sad', when: 'first' } */
export function parseFlowItem(item: string): { kind: string; name: string; when: FlowWhen } {
  const [body = '', cond] = item.split('?');
  const [kind = '', name = ''] = body.split(':');
  const when: FlowWhen = cond === 'first' ? 'first' : cond === 'replay' ? 'replay' : 'always';
  return { kind, name, when };
}

export async function runFlow(
  flow: readonly string[],
  h: FlowHandlers,
  opts: FlowOptions,
): Promise<void> {
  const items = flow.map(parseFlowItem);
  const firstPlay = items.findIndex((it) => it.kind === 'play');
  let greeted = false;
  for (const [index, it] of items.entries()) {
    if (opts.stopped?.()) return;
    if (it.when === 'first' && opts.replay) continue;
    if (it.when === 'replay' && !opts.replay) continue;
    if (opts.replay && it.kind === 'line' && (firstPlay === -1 || index < firstPlay)) {
      if (!greeted) {
        greeted = true;
        await h.replayGreeting();
      }
      continue;
    }
    if (it.kind === 'line') await h.line(it.name);
    else if (it.kind === 'play') await h.play(it.name);
    else if (it.kind === 'mission') await h.mission(it.name);
    else if (it.kind === 'revive') await h.revive();
    else if (it.kind === 'anim') await h.anim(it.name);
    else if (it.kind === 'outro_next') await h.outroNext();
  }
}
