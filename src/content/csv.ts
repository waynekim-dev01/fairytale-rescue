/**
 * 아주 작은 CSV 읽개·쓰개 (구글 시트에서 받은 CSV를 읽을 수 있을 만큼).
 * - 쉼표로 칸을 나누고, 쉼표·줄바꿈·따옴표가 든 칸은 큰따옴표로 감싼다 (RFC 4180).
 * - 맨 앞의 BOM(엑셀이 붙이는 보이지 않는 글자)은 지운다.
 */
export function parseCsv(text: string): string[][] {
  const src = text.startsWith('﻿') ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  // 완전히 빈 줄은 버린다
  return rows.filter((r) => !(r.length === 1 && r[0] === ''));
}

function quote(cell: string): string {
  return /[",\r\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell;
}

export function stringifyCsv(rows: string[][]): string {
  return `${rows.map((r) => r.map(quote).join(',')).join('\n')}\n`;
}

/** 첫 줄을 칸 이름으로 써서 { 칸이름: 값 } 목록으로 바꾼다. line은 파일의 줄 번호(1부터, 제목 줄 포함). */
export function csvRecords(rows: string[][]): { header: string[]; records: CsvRecord[] } {
  const [header = [], ...body] = rows;
  const records = body.map((cells, i) => {
    const values: Record<string, string> = {};
    header.forEach((h, j) => {
      values[h] = (cells[j] ?? '').trim();
    });
    return { line: i + 2, cellCount: cells.length, values };
  });
  return { header, records };
}

export interface CsvRecord {
  line: number;
  cellCount: number;
  values: Record<string, string>;
}
