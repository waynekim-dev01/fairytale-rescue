import { csvRecords, parseCsv } from './csv';
import type { LineRow } from './schema/tables';

/** 대사표 CSV 한 파일을 읽는다 (게임과 check-content가 같이 쓴다). */
export function parseLineTable(
  file: string,
  text: string,
): { header: string[]; rows: LineRow[]; badRows: { line: number; cellCount: number }[] } {
  const { header, records } = csvRecords(parseCsv(text));
  const badRows: { line: number; cellCount: number }[] = [];
  const rows: LineRow[] = [];
  for (const r of records) {
    if (r.cellCount !== header.length) badRows.push({ line: r.line, cellCount: r.cellCount });
    const v = r.values;
    rows.push({
      id: v['대사 ID'] ?? '',
      scene: v.장면 ?? '',
      situation: v.상황 ?? '',
      speaker: v.화자 ?? '',
      text: v.대사 ?? '',
      subtitle: v.자막 ?? '',
      emotion: v.감정 ?? '',
      speed: v.속도 ?? '',
      priority: v['녹음 순위'] ?? '',
      memo: v.메모 ?? '',
      file,
      line: r.line,
    });
  }
  return { header, rows, badRows };
}

/**
 * 대사 찾기. 장면 JSON은 대사를 변형 번호 없이 부른다 (예: vo_ch01_s2_hint_2).
 * 대사표에 그 ID가 그대로 있으면 그것, 없으면 끝에 _01, _02 … 가 붙은 변형들을 돌려준다.
 */
export class LineBook {
  readonly rows: LineRow[];
  private readonly byId = new Map<string, LineRow>();
  /** 최근에 쓴 변형 (같은 말을 연달아 하지 않게) */
  private readonly lastUsed = new Map<string, string>();

  constructor(rows: LineRow[]) {
    this.rows = rows;
    for (const r of rows) if (!this.byId.has(r.id)) this.byId.set(r.id, r);
  }

  get(id: string): LineRow | undefined {
    return this.byId.get(id);
  }

  resolve(ref: string): LineRow[] {
    const exact = this.byId.get(ref);
    if (exact) return [exact];
    const re = new RegExp(`^${ref}_\\d{2}$`);
    return this.rows.filter((r) => re.test(r.id));
  }

  /**
   * 변형 하나 고르기: 바로 전에 쓴 것은 피하고, 나머지 중에서 random(0~1)으로 고른다.
   * 아이 이름 대사(<ref>_name)는 hasName이 true일 때만 쓴다 (이름은 태블릿에만 저장).
   */
  pick(ref: string, opts: { hasName?: boolean; random?: () => number } = {}): LineRow | undefined {
    const named = opts.hasName ? this.resolve(`${ref}_name`) : [];
    const pool = named.length > 0 ? named : this.resolve(ref);
    if (pool.length === 0) return undefined;
    const last = this.lastUsed.get(ref);
    const choices = pool.length > 1 ? pool.filter((r) => r.id !== last) : pool;
    const random = opts.random ?? Math.random;
    const chosen = choices[Math.floor(random() * choices.length)] ?? choices[0];
    if (chosen) this.lastUsed.set(ref, chosen.id);
    return chosen;
  }
}
