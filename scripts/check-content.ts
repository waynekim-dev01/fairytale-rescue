/**
 * check-content — 장면·대사·config·자산 장부 자동 검사 (설계안 11절).
 * 실행: npm run check-content
 * 오류가 하나라도 있으면 실패(종료 코드 1). 경고는 알려만 준다.
 */
import { loadProject } from './check/load';
import { runChecks } from './check/rules';
import type { Issue } from './check/types';

function print(issue: Issue): void {
  const mark = issue.level === 'error' ? '✖ 오류' : issue.level === 'warn' ? '⚠ 경고' : 'ℹ 참고';
  console.log(`${mark} ${issue.code}  ${issue.where}  ${issue.message}`);
  if (issue.file) console.log(`   파일: ${issue.file}`);
  if (issue.fix) console.log(`   고치는 법: ${issue.fix}`);
}

async function main(): Promise<void> {
  const project = await loadProject('.');
  const lineCount = project.lineTables.reduce((n, t) => n + t.rows.length, 0);
  console.log(
    `check-content — 장면 ${project.scenes.length}개, 대사 ${lineCount}줄, 자산 ${project.assets.length}개 검사`,
  );
  console.log('   (B묶음 챕터 간 연결 아이템 검사는 챕터 2를 만들 때 켠다 — 형 결정)\n');
  const issues = runChecks(project);
  const order = (i: Issue) => (i.level === 'error' ? 0 : i.level === 'warn' ? 1 : 2);
  issues.sort((a, b) => order(a) - order(b) || a.code.localeCompare(b.code));
  for (const issue of issues) print(issue);
  const errors = issues.filter((i) => i.level === 'error').length;
  const warns = issues.filter((i) => i.level === 'warn').length;
  console.log(
    `\n결과: 오류 ${errors}개, 경고 ${warns}개 → ${errors === 0 ? '통과' : '실패 (오류가 0개여야 통과)'}`,
  );
  process.exit(errors === 0 ? 0 : 1);
}

main().catch((e: unknown) => {
  console.error(`✖ 검사를 시작하지 못했어요: ${(e as Error).message}`);
  process.exit(1);
});
