/**
 * check-offline — 빌드 결과(dist/)에 바깥 주소가 들어 있지 않은지 검사한다 (설계안 11절 H3).
 *
 * 게임 안에 "http://", "https://" 로 시작하는 글자가 있으면 모두 찾아서,
 * 아래 허용 목록(실제로 접속하지 않는 이름표 글자)에 없는 것이 하나라도 있으면 실패한다.
 * 실제 네트워크 요청이 0건인지는 브라우저 시험(13단계)이 한 번 더 확인한다.
 *
 * 실행: npm run check-offline   (먼저 npm run build)
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';

const DIST = 'dist';
const TEXT_EXT = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.webmanifest', '.txt']);

/** 들어 있어도 되는 주소 글자 — 브라우저가 이 주소로 접속하지 않는다. */
const ALLOWED: { pattern: RegExp; why: string }[] = [
  { pattern: /^http:\/\/www\.w3\.org\//, why: 'SVG·HTML 이름표(namespace)' },
  { pattern: /^https?:\/\/json-schema\.org\//, why: 'Zod 형식 이름표' },
  { pattern: /^https:\/\/phaser\.io\/?$/, why: 'Phaser 안내 문구' },
  {
    pattern: /^https:\/\/typecast\.ai\/?$/,
    why: '시작 화면 출처 표시 글자 (타입캐스트 무료 플랜 필수, README와 같은 문구) — 링크 아님, 접속 안 함',
  },
];

const URL_RE = /https?:\/\/[A-Za-z0-9._~:/?#@!$&'()*+,;=%-]+/g;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

function main(): void {
  if (!existsSync(DIST)) {
    console.error('✖ dist/ 폴더가 없어요. 먼저 npm run build 를 돌려 주세요.');
    process.exit(1);
  }
  const bad: string[] = [];
  let allowedCount = 0;
  for (const file of walk(DIST)) {
    if (!TEXT_EXT.has(extname(file))) continue;
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(URL_RE)) {
      const url = match[0];
      if (ALLOWED.some((a) => a.pattern.test(url))) {
        allowedCount++;
        continue;
      }
      bad.push(`${relative('.', file)}: ${url}`);
    }
  }
  if (bad.length > 0) {
    console.error(
      '✖ 오류 H3  빌드 결과에 바깥 주소가 들어 있어요. 게임은 인터넷 없이 돌아가야 해요.',
    );
    for (const b of bad) console.error(`   ${b}`);
    console.error(
      '   고치는 법: 그 주소를 쓰는 코드를 빼거나, 접속하지 않는 이름표라면 scripts/check-offline.ts 허용 목록에 이유와 함께 넣어 주세요.',
    );
    process.exit(1);
  }
  console.log(`✓ check-offline 통과 — 바깥 주소 0개 (이름표 글자 ${allowedCount}개는 허용 목록)`);
}

main();
