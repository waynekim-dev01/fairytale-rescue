/**
 * 대사 우선순위와 겹칠 때 규칙 (설계안 8절). 소리를 내는 방법은 모른다 — 시험할 수 있게.
 *
 * | 순위 | 종류                                   | 다른 대사가 나오는 중이면                              |
 * | 1    | 정답·숨은 정답·미션                     | 무엇이든 끊고 나온다                                   |
 * | 2    | 엉뚱한 답·공통 반응·맨손·줍기·조합       | 1순위 중이면 빠짐. 2순위 이하면 앞 대사를 끊는다        |
 * | 3    | 도착·문제·둘러보기·시범·마무리(나레이션) | 앞 대사가 끝날 때까지 기다렸다 나온다. 탭하면 넘김       |
 * | 4    | 힌트                                   | 기다렸다 나온다. 기다리는 힌트는 1개만(새 힌트로 바뀜)  |
 * | 5    | 장난·부기 찌르기                        | 다른 대사 중이면 빠짐 (효과음·움직임은 따로 나온다)      |
 */
export type Priority = 1 | 2 | 3 | 4 | 5;
export type Outcome = 'played' | 'interrupted' | 'skipped' | 'dropped';

/** 실제로 말하기: 끝나면 resolve. stop()이 불리면 바로 멈추고 resolve 해야 한다. */
export interface Speaker {
  run(): Promise<void>;
  stop(): void;
}

interface Active {
  priority: Priority;
  speaker: Speaker;
  stopReason?: Outcome;
}

interface Waiting {
  priority: Priority;
  make: () => Speaker;
  resolve: (o: Outcome) => void;
}

export class VoiceQueue {
  private active: Active | null = null;
  private waiting: Waiting[] = [];

  /** 지금 말하고 있는 대사의 순위 (없으면 null) */
  get current(): Priority | null {
    return this.active?.priority ?? null;
  }

  request(priority: Priority, make: () => Speaker): Promise<Outcome> {
    return new Promise<Outcome>((resolve) => {
      const cur = this.active?.priority;
      if (cur === undefined) {
        void this.start(priority, make, resolve);
        return;
      }
      if (priority === 1 || (priority === 2 && cur !== 1)) {
        this.interrupt('interrupted');
        void this.start(priority, make, resolve);
        return;
      }
      if (priority === 2 || priority === 5) {
        resolve('dropped');
        return;
      }
      if (priority === 4) {
        // 기다리는 힌트는 하나만: 앞서 기다리던 힌트는 빠진다
        for (const w of this.waiting.filter((x) => x.priority === 4)) w.resolve('dropped');
        this.waiting = this.waiting.filter((x) => x.priority !== 4);
      }
      this.waiting.push({ priority, make, resolve });
    });
  }

  /** 나레이션(3순위)을 탭으로 넘기기. 넘겼으면 true */
  skip(): boolean {
    if (this.active?.priority !== 3) return false;
    this.interrupt('skipped');
    return true;
  }

  /** 장면을 떠날 때: 모두 멈추고 기다리던 것도 빠짐 */
  clear(): void {
    for (const w of this.waiting) w.resolve('dropped');
    this.waiting = [];
    this.interrupt('interrupted');
  }

  private interrupt(reason: Outcome): void {
    if (!this.active) return;
    this.active.stopReason = reason;
    this.active.speaker.stop();
  }

  private async start(
    priority: Priority,
    make: () => Speaker,
    resolve: (o: Outcome) => void,
  ): Promise<void> {
    const speaker = make();
    const me: Active = { priority, speaker };
    this.active = me;
    try {
      await speaker.run();
    } finally {
      if (this.active === me) this.active = null;
      resolve(me.stopReason ?? 'played');
      if (!this.active) this.next();
    }
  }

  private next(): void {
    // 나레이션(3)이 힌트(4)보다 먼저
    this.waiting.sort((a, b) => a.priority - b.priority);
    const w = this.waiting.shift();
    if (w) void this.start(w.priority, w.make, w.resolve);
  }
}
