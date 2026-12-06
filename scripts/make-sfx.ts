/**
 * make-sfx — 프로토타입 임시 효과음을 합성해 만든다 (지시서 7번 "임시 자산", 설계안 8절).
 *
 * - ffmpeg의 소리 수식(aevalsrc)으로 짧고 부드러운 소리만 만든다. 버저음·큰 소리 없음 (assets-plan 6절).
 * - 파일 이름은 assets-plan 3절 규칙(sfx_범위_설명_번호.ogg). 나중에 같은 이름의 진짜 효과음
 *   (예: Kenney CC0)으로 덮어쓰면 코드와 장면 데이터는 그대로다.
 * - 이미 있는 파일은 건드리지 않는다. 만든 파일마다 assets/LICENSES.csv 에 "자체 제작(임시 합성)" 줄을 더한다.
 *
 * 실행: npm run make-sfx   (ffmpeg가 있어야 함 — 형 컴퓨터에서는 돌릴 일이 없다)
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { csvRecords, parseCsv, stringifyCsv } from '../src/content/csv';
import { LICENSE_COLUMNS } from '../src/content/schema/tables';

interface Recipe {
  id: string;
  /** 무슨 소리인가 (장부 메모) */
  what: string;
  sec: number;
  /** aevalsrc 수식 (t = 초). 소리 크기는 0.5 이하로 */
  expr: string;
}

/** 감쇠하는 사인파 하나: 진폭 a, 주파수 f, 시작 s초, 감쇠 k */
const note = (a: number, f: number, s: number, k: number) =>
  `${a}*sin(2*PI*${f}*(t-${s}))*exp(-${k}*(t-${s}))*gte(t,${s})`;

export const RECIPES: Recipe[] = [
  {
    id: 'sfx_ui_tap_01',
    what: '톡 (도구·카드·숫자 돌 고르기, 연타)',
    sec: 0.12,
    expr: note(0.35, 1320, 0, 45),
  },
  {
    id: 'sfx_ui_pickup_01',
    what: '숨은 도구 줍기 (두 음 올라감)',
    sec: 0.45,
    expr: `${note(0.3, 784, 0, 9)}+${note(0.3, 1175, 0.12, 8)}`,
  },
  {
    id: 'sfx_magic_sparkle_01',
    what: '정답·숨은 정답·맞힘 반짝 (네 음 올라감)',
    sec: 0.9,
    expr: [
      note(0.22, 1047, 0, 6),
      note(0.22, 1319, 0.08, 6),
      note(0.22, 1568, 0.16, 6),
      note(0.22, 2093, 0.24, 5),
    ].join('+'),
  },
  {
    id: 'sfx_magic_combo_01',
    what: '뚝딱 냄비 합치기 (두 번 두드리고 반짝)',
    sec: 0.8,
    expr: [
      note(0.35, 196, 0, 30),
      note(0.35, 196, 0.14, 30),
      note(0.22, 1319, 0.3, 6),
      note(0.22, 1760, 0.38, 5),
    ].join('+'),
  },
  {
    id: 'sfx_silly_boing_01',
    what: '엉뚱한 답·공통 반응 (뾰옹 스프링)',
    sec: 0.6,
    expr: '0.35*sin(2*PI*(260+90*sin(2*PI*11*t)*exp(-4*t))*t)*exp(-4*t)',
  },
  {
    id: 'sfx_silly_pong_01',
    what: '냄비에서 퐁 (안 맞는 두 도구)',
    sec: 0.3,
    expr: '0.4*sin(2*PI*(620-500*t)*t)*exp(-14*t)',
  },
  {
    id: 'sfx_silly_plop_01',
    what: '안 이어진 선이 툭 (내려가는 소리)',
    sec: 0.4,
    expr: '0.3*sin(2*PI*(760-700*t)*t)*exp(-8*t)',
  },
  {
    id: 'sfx_silly_growl_01',
    what: '배에서 꼬르륵 (낮게 꾸르륵거리다 잦아듦, v0.15 1-4 용)',
    sec: 1.1,
    expr: '0.3*sin(2*PI*(95+40*sin(2*PI*7*t))*t)*(0.6+0.4*sin(2*PI*5*t))*exp(-2.2*t)*(1-exp(-30*t))',
  },
  {
    id: 'sfx_ui_page_01',
    what: '종이 책장 넘기는 소리 (사르륵, 기획안 v0.19 화면 전환)',
    sec: 0.8,
    expr: '0.35*(2*random(0)-1)*(0.55+0.45*sin(2*PI*9*t))*sin(PI*t/0.8)*sin(PI*t/0.8)',
  },
  {
    id: 'sfx_silly_creak_01',
    what: '물레가 힘겹게 삐걱 (끼익거리는 소리 두 번, v0.18 1-3 용)',
    sec: 1,
    expr: '0.22*sin(2*PI*(420+180*sin(2*PI*3*t))*t)*(0.5+0.5*sin(2*PI*2*t-PI/2))*(1-exp(-25*t))*exp(-1.2*t)',
  },
];

const ROOT = 'assets/audio/sfx';
const LEDGER = 'assets/LICENSES.csv';

function make(r: Recipe): void {
  const out = join(ROOT, `${r.id}.ogg`);
  execFileSync('ffmpeg', [
    '-hide_banner',
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    `aevalsrc='${r.expr}':s=44100:d=${r.sec}`,
    // 끝을 살짝 줄여 딸깍 소리가 안 나게
    '-af',
    `afade=t=out:st=${Math.max(0, r.sec - 0.04)}:d=0.04`,
    '-ac',
    '1',
    '-c:a',
    'libvorbis',
    '-q:a',
    '4',
    out,
  ]);
}

function main(): void {
  mkdirSync(ROOT, { recursive: true });
  const rows: string[][] = existsSync(LEDGER)
    ? parseCsv(readFileSync(LEDGER, 'utf8'))
    : [[...LICENSE_COLUMNS]];
  const listed = new Set(csvRecords(rows).records.map((r) => r.values.파일));
  const today = new Date().toISOString().slice(0, 10);
  let made = 0;
  for (const r of RECIPES) {
    const file = `${r.id}.ogg`;
    if (!existsSync(join(ROOT, file))) {
      make(r);
      made++;
      console.log(`   만듦: ${ROOT}/${file}  ${r.sec}초  ${r.what}`);
    }
    if (listed.has(file)) continue;
    rows.push([
      file,
      '효과음',
      '자체 제작(임시 합성)',
      'Claude Code',
      '자체',
      'O',
      'O',
      'X',
      today,
      `임시 — ${r.what}. 진짜 효과음으로 교체 예정`,
    ]);
    listed.add(file);
  }
  writeFileSync(LEDGER, stringifyCsv(rows));
  console.log(made ? `✓ 임시 효과음 ${made}개를 만들었어요.` : '✓ 새로 만들 효과음이 없어요.');
}

main();
