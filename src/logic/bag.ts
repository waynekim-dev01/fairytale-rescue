import type { Scene } from '../content/schema/scene';

/**
 * 도구 가방과 뚝딱 냄비 (기획안 4장, 형 결정 4·5). Phaser 없음 — 시험할 수 있게.
 *
 * - 시작 가방: 숨은 도구(found_at)와 냄비로 만드는 도구(made)는 없다.
 * - 도구를 톡 → 손에 든다(고름). 한 번 더 톡 → 내려놓는다.
 * - 도구를 든 채 냄비를 톡 → 냄비에 들어간다. 두 개가 들어가면 합쳐 보거나("뚝딱"), 안 맞으면 "퐁" 하고 가방으로.
 * - 아무것도 안 든 채 냄비를 톡 → 넣은 도구가 가방으로 돌아온다. 시간 제한 없음.
 * - 칸 고정: 도구마다 처음 들어온 칸이 제 자리다. 냄비에 가면 칸이 비고, 돌아오면 같은 칸으로.
 *   (줍거나 만든 도구는 처음 들어올 때 다음 빈 칸을 받는다. 칸 수 검사는 check-content F9)
 */
export type PotResult =
  | { kind: 'added'; tool: string }
  | { kind: 'made'; result: string; used: [string, string]; anim: string }
  | { kind: 'pong'; returned: string[] }
  | { kind: 'returned'; returned: string[] }
  | { kind: 'empty' };

export class Bag {
  /** 가방에 든 도구 (순서 = 칸 순서) */
  readonly inBag: string[] = [];
  /** 냄비에 든 도구 */
  readonly pot: string[] = [];
  selected: string | null = null;
  /** 3분 뒤 좁혀 준 도구 (null이면 좁히지 않음) */
  narrowed: Set<string> | null = null;
  /** 칸 주인 (칸 번호 = 자리) */
  private readonly owners: string[] = [];

  constructor(
    private readonly scene: Scene,
    private readonly capacity: number,
  ) {
    for (const t of scene.tools) if (!t.found_at && !t.made) this.add(t.id);
  }

  /** 3분 뒤 좁히기에서 남긴 도구인가 (좁히지 않았으면 모두 쓸 수 있음) */
  usable(id: string): boolean {
    return !this.narrowed || this.narrowed.has(id);
  }

  /** 칸별 도구 (비었으면 null). 화면은 이 순서대로 그린다 */
  layout(): (string | null)[] {
    return this.owners.map((id) => (this.has(id) ? id : null));
  }

  has(id: string): boolean {
    return this.inBag.includes(id);
  }

  /** 도구를 톡: 고르기 ↔ 내려놓기. 고른 도구를 돌려준다 */
  select(id: string): string | null {
    if (!this.has(id) || !this.usable(id)) return this.selected;
    this.selected = this.selected === id ? null : id;
    return this.selected;
  }

  deselect(): void {
    this.selected = null;
  }

  /** 숨은 도구 줍기 (형 결정 4). 이미 있으면 false */
  pickup(id: string): boolean {
    if (this.has(id) || this.pot.includes(id)) return false;
    this.add(id);
    return true;
  }

  /** 연출이 도구를 가져감 (take_tool). 칸은 비워 둔다 */
  take(id: string): void {
    this.remove(id);
    if (this.selected === id) this.selected = null;
  }

  /** 아직 줍지 않은, 이 숨김 자리에 숨은 도구 */
  hiddenAt(spotId: string): string | undefined {
    return this.scene.tools.find(
      (t) => t.found_at === spotId && !this.has(t.id) && !this.pot.includes(t.id),
    )?.id;
  }

  tapPot(): PotResult {
    if (this.selected) {
      const tool = this.selected;
      this.selected = null;
      this.remove(tool);
      this.pot.push(tool);
      if (this.pot.length < Math.min(this.capacity, 2)) return { kind: 'added', tool };
      return this.cook();
    }
    if (this.pot.length > 0) {
      const returned = this.pot.splice(0);
      this.inBag.push(...returned);
      return { kind: 'returned', returned };
    }
    return { kind: 'empty' };
  }

  /** 끌어다 놓기로 도구를 냄비에 (기획안 v0.15) = 그 도구를 고르고 냄비를 톡 한 것과 같다 */
  putInPot(id: string): PotResult {
    if (!this.has(id)) return { kind: 'empty' };
    this.selected = id;
    return this.tapPot();
  }

  /**
   * 끌어다 놓기로 도구를 다른 도구 위에 (기획안 v0.15): 냄비를 거치지 않고 바로 합친다.
   * 조합이 있으면 두 도구가 빠지고 결과 도구가 생김, 없으면 "퐁" — 둘 다 가방에 그대로.
   */
  combine(a: string, b: string): PotResult {
    if (a === b || !this.has(a) || !this.has(b)) return { kind: 'empty' };
    if (this.selected === a || this.selected === b) this.selected = null;
    const combo = this.findCombo(a, b);
    if (!combo) return { kind: 'pong', returned: [a, b] };
    this.remove(a);
    this.remove(b);
    this.add(combo.result);
    return { kind: 'made', result: combo.result, used: [a, b], anim: combo.anim };
  }

  private findCombo(a: string, b: string) {
    return this.scene.combos.find((c) => (c.a === a && c.b === b) || (c.a === b && c.b === a));
  }

  private cook(): PotResult {
    const [a, b] = this.pot;
    if (!a || !b) return { kind: 'empty' };
    const combo = this.findCombo(a, b);
    this.pot.splice(0);
    if (!combo) {
      this.inBag.push(a, b);
      return { kind: 'pong', returned: [a, b] };
    }
    this.add(combo.result);
    return { kind: 'made', result: combo.result, used: [a, b], anim: combo.anim };
  }

  private add(id: string): void {
    this.inBag.push(id);
    // 좁힌 뒤에 줍거나 만든 도구는 쓸 수 있게
    this.narrowed?.add(id);
    if (!this.owners.includes(id)) this.owners.push(id);
  }

  private remove(id: string): void {
    const i = this.inBag.indexOf(id);
    if (i >= 0) this.inBag.splice(i, 1);
  }
}
