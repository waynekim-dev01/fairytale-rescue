/**
 * 저장소에서 config·장면·대사표·자산·장부·엔진 코드를 읽어 Project로 만든다.
 * 형식(스키마)에 맞지 않는 파일은 D5(또는 판정 숫자면 D6) 문제로 기록하고 검사 대상에서 뺀다.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import JSON5 from 'json5';
import type { z } from 'zod';
import { csvRecords, parseCsv } from '../../src/content/csv';
import { GameConfigSchema } from '../../src/content/schema/config';
import { ChapterSchema, FallbacksSchema, SceneSchema } from '../../src/content/schema/scene';
import type { LineRow } from '../../src/content/schema/tables';
import type { AssetEntry, ImageInfo, Issue, LineTable, Located, Project } from './types';

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .sort()
    .flatMap((name) => {
      const full = join(dir, name);
      return statSync(full).isDirectory() ? walk(full) : [full];
    });
}

function rel(path: string, root: string): string {
  return relative(root, path).split('\\').join('/');
}

/** zod 오류를 한국어 문제 목록으로. 모르는 칸에 숫자가 들어 있으면 D6(판정 숫자는 config로). */
export function schemaIssues(
  error: z.ZodError,
  raw: unknown,
  file: string,
  where: string,
): Issue[] {
  return error.issues.map((issue) => {
    const path = issue.path.join('.');
    if (issue.code === 'unrecognized_keys') {
      let node: unknown = raw;
      for (const key of issue.path)
        node = (node as Record<PropertyKey, unknown>)?.[key as PropertyKey];
      const numeric = issue.keys.filter(
        (k) => typeof (node as Record<string, unknown>)?.[k] === 'number',
      );
      if (numeric.length > 0) {
        return {
          code: 'D6',
          level: 'error',
          where,
          file,
          message: `판정 숫자 칸 ${numeric.map((k) => `"${k}"`).join(', ')}이 장면 JSON에 있어요 (${path || '맨 위'}). 시간·허용 범위·크기 숫자는 config/game.json5에만 둬요.`,
          fix: 'config/game.json5의 해당 칸을 고치고, 장면 JSON에서는 이 칸을 지워 주세요.',
        } satisfies Issue;
      }
    }
    return {
      code: 'D5',
      level: 'error',
      where,
      file,
      message: `형식이 맞지 않아요 (${path || '맨 위'}): ${issue.message}`,
      fix: '설계안 6절의 칸 이름과 모양을 보고 고쳐 주세요.',
    } satisfies Issue;
  });
}

function readJson(file: string, loadIssues: Issue[]): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    loadIssues.push({
      code: 'D5',
      level: 'error',
      where: file,
      file,
      message: `JSON 문법이 틀렸어요: ${(e as Error).message}`,
      fix: '쉼표·따옴표·괄호가 빠지거나 남지 않았는지 봐 주세요.',
    });
    return undefined;
  }
}

function parseLocated<T>(
  schema: z.ZodType<T>,
  file: string,
  root: string,
  loadIssues: Issue[],
): Located<T> | null {
  const raw = readJson(file, loadIssues);
  if (raw === undefined) return null;
  const r = schema.safeParse(raw);
  const relFile = rel(file, root);
  if (!r.success) {
    const where = (raw as { id?: string })?.id ?? relFile;
    loadIssues.push(...schemaIssues(r.error, raw, relFile, where));
    return null;
  }
  return { file: relFile, data: r.data };
}

export function readLineTable(file: string, text: string): LineTable {
  const { header, records } = csvRecords(parseCsv(text));
  const badRows: LineTable['badRows'] = [];
  const rows: LineRow[] = [];
  for (const r of records) {
    if (r.cellCount !== header.length) badRows.push({ line: r.line, cellCount: r.cellCount });
    const v = r.values;
    rows.push({
      id: v['대사 ID'] ?? '',
      scene: v.장면 ?? '',
      situation: v.상황 ?? '',
      text: v.대사 ?? '',
      subtitle: v.자막 ?? '',
      emotion: v.감정 ?? '',
      speed: v.속도 ?? '',
      memo: v.메모 ?? '',
      file,
      line: r.line,
    });
  }
  return { file, header, rows, badRows };
}

async function imageInfo(path: string): Promise<ImageInfo | undefined> {
  try {
    const sharp = (await import('sharp')).default;
    const m = await sharp(path).metadata();
    return {
      width: m.width ?? 0,
      height: m.height ?? 0,
      hasAlpha: Boolean(m.hasAlpha),
      format: m.format ?? 'unknown',
    };
  } catch {
    return undefined;
  }
}

export async function loadProject(root = '.'): Promise<Project> {
  const loadIssues: Issue[] = [];
  const p = (...parts: string[]) => join(root, ...parts);

  // config
  const configText = readFileSync(p('config', 'game.json5'), 'utf8');
  const configRaw = JSON5.parse(configText);
  const configResult = GameConfigSchema.safeParse(configRaw);
  if (!configResult.success) {
    const issues = schemaIssues(configResult.error, configRaw, 'config/game.json5', 'config');
    const msg = issues.map((i) => `${i.message}`).join('\n');
    throw new Error(`config/game.json5 형식이 맞지 않아 검사를 시작할 수 없어요.\n${msg}`);
  }
  const config = configResult.data;

  // 챕터·장면
  const chapterDirs = existsSync(p('content', 'chapters'))
    ? readdirSync(p('content', 'chapters')).sort()
    : [];
  const chapters: Project['chapters'] = [];
  const scenes: Project['scenes'] = [];
  for (const dir of chapterDirs) {
    const chapterFile = p('content', 'chapters', dir, 'chapter.json');
    if (existsSync(chapterFile)) {
      const c = parseLocated(ChapterSchema, chapterFile, root, loadIssues);
      if (c) chapters.push(c);
    }
    for (const f of walk(p('content', 'chapters', dir, 'scenes')).filter((f) =>
      f.endsWith('.json'),
    )) {
      const s = parseLocated(SceneSchema, f, root, loadIssues);
      if (s) scenes.push(s);
    }
  }

  // 공통 반응
  const fbFile = p('content', 'common', 'fallbacks.json');
  const fallbacks = existsSync(fbFile)
    ? parseLocated(FallbacksSchema, fbFile, root, loadIssues)
    : null;

  // 대사표
  const lineTables = walk(p('content', 'lines'))
    .filter((f) => f.endsWith('.csv'))
    .map((f) => readLineTable(rel(f, root), readFileSync(f, 'utf8')));

  // 자산
  const assets: AssetEntry[] = [];
  for (const f of walk(p('assets'))) {
    const path = rel(f, p('assets'));
    const file = path.split('/').pop() ?? path;
    const id = file.endsWith('.rig.json')
      ? file.slice(0, -'.json'.length)
      : file.replace(/\.[^.]+$/, '');
    const entry: AssetEntry = { path, file, id, bytes: statSync(f).size };
    if (/\.(webp|png|jpe?g)$/i.test(file)) entry.image = await imageInfo(f);
    assets.push(entry);
  }

  // 장부
  const licFile = p('assets', 'LICENSES.csv');
  let licenses: Project['licenses'] = null;
  if (existsSync(licFile)) {
    const { header, records } = csvRecords(parseCsv(readFileSync(licFile, 'utf8')));
    licenses = { header, rows: records };
  }

  // 엔진 코드와 원문 (H1·H2)
  const sources = walk(p('src'))
    .filter((f) => /\.(ts|js)$/.test(f))
    .map((f) => ({ file: rel(f, root), text: readFileSync(f, 'utf8') }));
  const rawTexts = [
    { file: 'config/game.json5', text: configText },
    ...walk(p('content')).map((f) => ({ file: rel(f, root), text: readFileSync(f, 'utf8') })),
  ];

  return {
    config,
    chapters,
    scenes,
    lineTables,
    fallbacks,
    assets,
    licenses,
    sources,
    rawTexts,
    loadIssues,
  };
}
