/**
 * 장면 순서 진행자 (설계안 5절). Phaser를 모른다 — 시험할 수 있게.
 *
 * 장면 JSON의 flow 목록을 차례로 돈다:
 *   line:<이름>   → 장면 lines의 대사
 *   play:<단계>   → 놀이 단계 (조작이 끝나거나 정답이 나올 때까지)
 *   mission:<id>  → 학습 미션
 *   revive        → 색과 움직임이 돌아옴
 * 엔진은 순서를 모르고 목록대로만 돈다.
 *
 * 같은 장면을 다시 하면 첫 놀이 전의 대사(도착·문제 설명)를 건너뛰고
 * 공용 "다시 하기" 대사 하나로 바꾼다 (기획안 4장).
 */
export interface FlowHandlers {
  line(name: string): Promise<void>;
  play(stepId: string): Promise<void>;
  mission(missionId: string): Promise<void>;
  revive(): Promise<void>;
  replayGreeting(): Promise<void>;
}

export interface FlowOptions {
  replay: boolean;
  /** 장면을 떠나면 true를 돌려준다 → 남은 칸은 하지 않음 */
  stopped?: () => boolean;
}

export async function runFlow(
  flow: readonly string[],
  h: FlowHandlers,
  opts: FlowOptions,
): Promise<void> {
  const firstPlay = flow.findIndex((item) => item.startsWith('play:'));
  let greeted = false;
  for (const [index, item] of flow.entries()) {
    if (opts.stopped?.()) return;
    const [kind, name = ''] = item.split(':');
    if (opts.replay && kind === 'line' && (firstPlay === -1 || index < firstPlay)) {
      if (!greeted) {
        greeted = true;
        await h.replayGreeting();
      }
      continue;
    }
    if (kind === 'line') await h.line(name);
    else if (kind === 'play') await h.play(name);
    else if (kind === 'mission') await h.mission(name);
    else if (kind === 'revive') await h.revive();
  }
}
