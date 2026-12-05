/**
 * check-content 규칙 (설계안 11절). 규칙 번호가 표와 같다.
 * B묶음(챕터 간 연결 아이템)은 챕터 2를 만들 때 켠다 (형 결정) — 지금은 검사하지 않는다.
 */
import { LineBook } from '../../src/content/lines';
import {
  missionImageRefs,
  missionLineRefs,
  useImageRefs,
  useLineRefs,
} from '../../src/content/refs';
import {
  BOOGI_TAP_LINES,
  COMMON_LINES,
  ENGINE_SFX,
  numberPiece,
  REQUIRED_ASSETS,
} from '../../src/content/required';
import {
  type Answer,
  isNumberMission,
  type Scene,
  type SceneObject,
} from '../../src/content/schema/scene';
import {
  COMMON_SCENE_LABELS,
  LICENSE_COLUMNS,
  LICENSE_REQUIRED,
  LINE_COLUMNS,
  LINE_SITUATIONS,
  NAME_SLOT,
  NO_TOOL_NAME_SITUATIONS,
  NUMBER_PIECE,
  QUESTION_SITUATIONS,
  RECORD_PRIORITIES,
  situationBase,
  subtitleLength,
  visibleLength,
} from '../../src/content/schema/tables';
import { type Cue, VISIBLE_CUES } from '../../src/cues/catalog';
import { DEVICE_NAMES, INTERACTIONS } from '../../src/interactions/catalog';
import { type CardVariant, findValidPick } from '../../src/logic/cards';
import { parseFlowItem } from '../../src/logic/flow';
import { bareAnims } from '../../src/logic/judge';
import { stageSpan } from '../../src/logic/layout';
import { missionAnswer } from '../../src/logic/mission';
import { PARTICLE_KINDS, PRESETS, particleAssetId } from '../../src/motion/catalog';
import { nameProblems, specProblems } from './asset-rules';
import type { Issue, Located, Project } from './types';

type Add = (issue: Issue) => void;
type SceneL = Located<Scene>;

// ───────────────────────── 도우미 ─────────────────────────

const good = (s: Scene) => s.answers.filter((a) => a.kind !== 'silly');
/** 도구 쓰기 단계가 있는 장면인가 — 결말 장면(v0.18 1-5)은 정답·엉뚱한 답·힌트·도구 검사를 받지 않는다 */
export const toolScene = (s: Scene) =>
  Object.values(s.steps).some((st) => st.interactions.some((u) => u.type === 'tool_use'));
const bagTools = (s: Scene) => s.tools.filter((t) => !t.made);

/** 정답·숨은 정답에 쓰이는 도구 (냄비로 만든 도구면 재료까지) */
function answerToolIds(s: Scene, kinds: Answer['kind'][] = ['correct', 'hidden']): Set<string> {
  const out = new Set<string>();
  const addTool = (id: string) => {
    if (out.has(id)) return;
    out.add(id);
    for (const c of s.combos) {
      if (c.result === id) {
        addTool(c.a);
        addTool(c.b);
      }
    }
  };
  for (const a of s.answers) {
    if (kinds.includes(a.kind) && a.tool && a.tool !== 'hand') addTool(a.tool);
  }
  return out;
}

/** 장비가 필요한 조작의 대체 사슬 문제 (없으면 undefined) — 11절 A7 */
export function chainProblem(type: string): string | undefined {
  const info = INTERACTIONS[type];
  if (!info || info.needs === 'none') return undefined;
  const chain = info.fallback ?? [];
  const device = DEVICE_NAMES[info.needs];
  if (chain.length === 0) return `${device}가 필요한데 대체 사슬이 없어요.`;
  const seen = new Set([type]);
  for (const next of chain) {
    if (!INTERACTIONS[next]) return `대체 사슬의 "${next}"가 설명표에 없어요.`;
    if (seen.has(next)) return `대체 사슬에 "${next}"가 두 번 나와요.`;
    seen.add(next);
  }
  const last = chain[chain.length - 1] ?? '';
  const lastInfo = INTERACTIONS[last];
  if (lastInfo && lastInfo.needs !== 'none') {
    return `대체 사슬 맨 끝 "${last}"도 ${DEVICE_NAMES[lastInfo.needs]}가 필요해요. 맨 끝은 장비가 필요 없는 조작이어야 해요.`;
  }
  return undefined;
}

function interactionUses(s: Scene) {
  return Object.values(s.steps).flatMap((st) => st.interactions);
}

function allCues(s: Scene): { animId: string; cue: Cue }[] {
  return Object.entries(s.anims).flatMap(([animId, cues]) => cues.map((cue) => ({ animId, cue })));
}

// ───────────────────────── A. 기획안 10장 자동 검사 ─────────────────────────

function ruleA(p: Project, add: Add): void {
  const { check } = p.config;
  for (const { file, data: s } of p.scenes) {
    const correct = s.answers.filter((a) => a.kind === 'correct').length;
    const hidden = s.answers.filter((a) => a.kind === 'hidden').length;
    const tools = toolScene(s);
    if (tools && correct < check.min_correct) {
      add({
        code: 'A1',
        level: 'error',
        where: s.id,
        file,
        message: `정답이 ${correct}개예요. 장면마다 정답이 ${check.min_correct}개 이상 있어야 해요.`,
        fix: 'answers에 "kind": "correct"인 답을 더 넣어 주세요.',
      });
    }
    if (tools && hidden < check.min_hidden) {
      add({
        code: 'A1',
        level: 'error',
        where: s.id,
        file,
        message: `숨은 정답이 ${hidden}개예요. ${check.min_hidden}개 이상 있어야 해요.`,
        fix: 'answers에 "kind": "hidden"인 답을 넣어 주세요.',
      });
    }
    // A2: 한 장면 안 유형은 모두 달라야
    const seen = new Map<string, string>();
    for (const a of good(s)) {
      const before = seen.get(a.type);
      if (before) {
        add({
          code: 'A2',
          level: 'error',
          where: s.id,
          file,
          message: `정답 "${before}"와 "${a.id}"의 유형이 둘 다 "${a.type}"예요. 한 장면 안 정답은 유형이 모두 달라야 해요.`,
          fix: '둘 중 하나를 다른 방법(다른 유형)으로 바꿔 주세요.',
        });
      } else {
        seen.set(a.type, a.id);
      }
    }
    // A4: 추가 요소
    const chapter = p.chapters.find((c) => c.data.id === s.chapter)?.data;
    const boards = Object.values(s.steps).filter((st) => st.board_puzzle).length;
    const spell = chapter?.spell?.scene_no === s.scene_no ? 1 : 0;
    const extras = boards + s.missions.length + spell;
    if (extras > check.max_extras) {
      add({
        code: 'A4',
        level: 'error',
        where: s.id,
        file,
        message: `추가 요소가 ${extras}개예요 (보드게임 퍼즐 ${boards}, 학습 미션 ${s.missions.length}, 주문 ${spell}). 장면당 ${check.max_extras}개까지예요.`,
        fix: '하나를 빼거나 다른 장면으로 옮겨 주세요.',
      });
    }
    // A6: 시간 예산
    if (s.time_budget_sec > check.max_scene_sec) {
      add({
        code: 'A6',
        level: 'error',
        where: s.id,
        file,
        message: `시간 예산이 ${s.time_budget_sec}초예요. ${check.max_scene_sec}초 이하여야 해요.`,
      });
    }
    // A7: 장비가 필요한 조작은 대체 사슬이 있고, 맨 끝은 장비가 필요 없어야
    for (const use of interactionUses(s)) {
      const problem = chainProblem(use.type);
      if (problem) {
        add({
          code: 'A7',
          level: 'error',
          where: s.id,
          file,
          message: `"${use.type}" 조작: ${problem}`,
          fix: 'src/interactions/catalog.ts에 대체 사슬(fallback)을 적고, 맨 끝은 장비가 필요 없는 조작으로 해 주세요.',
        });
      }
    }
    // F8: 몸으로 하는 동작은 장면당 1개까지 (기획안 4장, 표정 포함 — 형 결정)
    const bodies = [...new Set(interactionUses(s).map((u) => u.type))].filter(
      (type) => INTERACTIONS[type]?.body,
    );
    if (bodies.length > 1) {
      add({
        code: 'F8',
        level: 'error',
        where: s.id,
        file,
        message: `몸으로 하는 동작이 ${bodies.length}개예요 (${bodies.join(', ')}). 장면당 1개까지예요.`,
        fix: '하나만 남기고 나머지는 다른 장면으로 옮겨 주세요.',
      });
    }
  }
  // A7: 설명표 자체도 검사
  for (const type of Object.keys(INTERACTIONS)) {
    const problem = chainProblem(type);
    if (problem) {
      add({
        code: 'A7',
        level: 'error',
        where: type,
        file: 'src/interactions/catalog.ts',
        message: `"${type}": ${problem}`,
      });
    }
  }

  // A2 이웃 장면, A5 조작 겹침 — 챕터별로
  const byChapter = new Map<string, SceneL[]>();
  for (const s of p.scenes)
    byChapter.set(s.data.chapter, [...(byChapter.get(s.data.chapter) ?? []), s]);
  for (const [chapter, list] of byChapter) {
    const byNo = new Map(list.map((s) => [s.data.scene_no, s]));
    for (const s of list) {
      const next = byNo.get(s.data.scene_no + 1);
      if (!next) continue;
      const mine = new Set(good(s.data).map((a) => a.type));
      for (const a of good(next.data)) {
        if (mine.has(a.type)) {
          add({
            code: 'A2',
            level: 'error',
            where: `${s.data.id} ↔ ${next.data.id}`,
            file: next.file,
            message: `이웃한 두 장면에 같은 유형 "${a.type}" 정답이 있어요.`,
            fix: '한쪽 정답을 다른 유형으로 바꿔 주세요.',
          });
        }
      }
    }
    // A5: 같은 조작은 연달아 X, 챕터당 최대 N번, 두 번째는 변형 (tool_use 같은 기본 조작은 예외)
    const usage = new Map<
      string,
      { no: number; variant: string; file: string; repeatOk?: string }[]
    >();
    for (const s of list) {
      const types = new Map<string, string>();
      for (const use of interactionUses(s.data)) {
        if (INTERACTIONS[use.type]?.basic) continue;
        if (!types.has(use.type)) types.set(use.type, use.variant ?? 'basic');
      }
      for (const [type, variant] of types) {
        usage.set(type, [
          ...(usage.get(type) ?? []),
          { no: s.data.scene_no, variant, file: s.file, repeatOk: s.data.repeat_ok?.[type] },
        ]);
      }
    }
    const limit = p.config.check.same_interaction_per_chapter;
    for (const [type, uses] of usage) {
      uses.sort((a, b) => a.no - b.no);
      for (let i = 1; i < uses.length; i++) {
        const prev = uses[i - 1];
        const cur = uses[i];
        // 뒤 장면 JSON의 repeat_ok에 이유가 있으면 "연달아"만 봐 준다 (v0.18 1-5 숫자 카드)
        if (prev && cur && cur.no === prev.no + 1 && !cur.repeatOk) {
          add({
            code: 'A5',
            level: 'error',
            where: `${chapter} 장면 ${prev.no}·${cur.no}`,
            file: cur.file,
            message: `"${type}" 조작이 이어지는 두 장면에 연달아 나와요.`,
            fix: '둘 중 한 장면의 조작을 바꿔 주세요 (형 결정 6).',
          });
        }
      }
      if (uses.length > limit) {
        add({
          code: 'A5',
          level: 'error',
          where: chapter,
          message: `"${type}" 조작을 한 챕터에서 ${uses.length}번 써요. 최대 ${limit}번이에요.`,
        });
      }
      const variants = uses.map((u) => u.variant);
      if (new Set(variants).size < variants.length) {
        add({
          code: 'A5',
          level: 'error',
          where: chapter,
          message: `"${type}" 조작을 두 번 쓰는데 변형(variant)이 같아요 (${variants.join(', ')}). 두 번째는 다른 변형이어야 해요.`,
        });
      }
    }
  }

  // A3: method_key 전체 유일
  const keys = new Map<string, string>();
  for (const { file, data: s } of p.scenes) {
    for (const a of s.answers) {
      if (a.kind === 'silly' || a.shared_reason) continue;
      const first = keys.get(a.method_key);
      if (first) {
        add({
          code: 'A3',
          level: 'error',
          where: `${s.id}/${a.id}`,
          file,
          message: `method_key "${a.method_key}"가 ${first}에도 있어요. 구체적인 방법은 게임 전체에서 한 번만 써요.`,
          fix: '다른 방법으로 바꾸거나, 원작 재현처럼 일부러 겹치는 거면 shared_reason에 이유를 적어 주세요.',
        });
      } else {
        keys.set(a.method_key, `${s.id}/${a.id}`);
      }
    }
  }
}

// ───────────────────────── C. 자산과 라이선스 장부 ─────────────────────────

function ruleC(p: Project, add: Add): void {
  const files = p.assets.filter((a) => a.path !== 'LICENSES.csv');
  const lic = p.licenses;
  if (!lic) {
    if (files.length > 0) {
      add({
        code: 'C1',
        level: 'error',
        where: 'assets/LICENSES.csv',
        message: '라이선스 장부가 없어요. assets/ 안 모든 파일은 장부에 한 줄씩 있어야 해요.',
      });
    }
  } else {
    const headerOk =
      lic.header.length === LICENSE_COLUMNS.length &&
      LICENSE_COLUMNS.every((c, i) => lic.header[i]?.trim() === c);
    if (!headerOk) {
      add({
        code: 'C3',
        level: 'error',
        where: 'assets/LICENSES.csv',
        file: 'assets/LICENSES.csv',
        message: `장부 첫 줄(칸 이름)이 assets-plan 8절과 달라요. 이 순서여야 해요: ${LICENSE_COLUMNS.join(', ')}`,
      });
    }
    const listed = new Map<string, number>();
    for (const r of lic.rows) {
      const name = r.values.파일 ?? '';
      if (listed.has(name)) {
        add({
          code: 'C3',
          level: 'error',
          where: name,
          file: `assets/LICENSES.csv ${r.line}번째 줄`,
          message: '같은 파일이 장부에 두 번 있어요.',
        });
      }
      listed.set(name, r.line);
      if (headerOk) {
        const empty = LICENSE_REQUIRED.filter((c) => !(r.values[c] ?? '').trim());
        if (empty.length > 0) {
          add({
            code: 'C3',
            level: 'error',
            where: name || `${r.line}번째 줄`,
            file: `assets/LICENSES.csv ${r.line}번째 줄`,
            message: `장부의 ${empty.join(', ')} 칸이 비어 있어요.`,
          });
        }
      }
    }
    const fileNames = new Set(files.map((a) => a.file));
    for (const a of files) {
      if (!listed.has(a.file)) {
        add({
          code: 'C1',
          level: 'error',
          where: `assets/${a.path}`,
          file: 'assets/LICENSES.csv',
          message: '라이선스 장부에 없어요.',
          fix: '이 파일의 줄(출처·만든 이·라이선스·확인일)을 추가해 주세요.',
        });
      }
    }
    for (const [name, line] of listed) {
      if (name && !fileNames.has(name)) {
        add({
          code: 'C2',
          level: 'warn',
          where: name,
          file: `assets/LICENSES.csv ${line}번째 줄`,
          message: '장부에 있는데 파일이 없어요.',
        });
      }
    }
  }
  const byId = new Map<string, string[]>();
  for (const a of files) {
    for (const problem of nameProblems(a)) {
      add({ code: 'C4', level: 'error', where: `assets/${a.path}`, message: problem });
    }
    for (const problem of specProblems(a)) {
      add({ code: 'C5', level: 'error', where: `assets/${a.path}`, message: problem });
    }
    byId.set(a.id, [...(byId.get(a.id) ?? []), a.path]);
  }
  for (const [id, paths] of byId) {
    if (paths.length > 1) {
      add({
        code: 'C6',
        level: 'error',
        where: id,
        message: `자산 ID(파일 이름)가 겹쳐요: ${paths.map((x) => `assets/${x}`).join(', ')}`,
      });
    }
  }
  // 장면 하나 용량 경고 (7절)
  const sizeOf = new Map(files.map((a) => [a.id, a.bytes]));
  for (const { file, data: s } of p.scenes) {
    const ids = new Set(sceneAssetRefs(s).map((r) => r.id));
    let bytes = 0;
    for (const id of ids) bytes += sizeOf.get(id) ?? 0;
    const mb = bytes / 1024 / 1024;
    if (mb > p.config.check.scene_budget_mb) {
      add({
        code: 'C5',
        level: 'warn',
        where: s.id,
        file,
        message: `장면 자산이 ${mb.toFixed(1)}MB예요 (예산 ${p.config.check.scene_budget_mb}MB).`,
      });
    }
  }
}

// ───────────────────────── D. 연결·형식 ─────────────────────────

function sceneAssetRefs(s: Scene): { id: string; what: string }[] {
  const refs: { id: string; what: string }[] = [{ id: s.background, what: '배경' }];
  for (const o of s.objects) if ('img' in o) refs.push({ id: o.img, what: `물체 ${o.id}` });
  for (const t of s.tools) refs.push({ id: t.icon, what: `도구 ${t.id} 아이콘` });
  for (const m of s.missions) refs.push(...missionImageRefs(m));
  for (const { animId, cue } of allCues(s)) {
    if (cue.do === 'swap') refs.push({ id: cue.img, what: `연출 ${animId}` });
    if (cue.do === 'tool_visit' && cue.img) refs.push({ id: cue.img, what: `연출 ${animId}` });
    if (cue.do === 'sfx') refs.push({ id: cue.id, what: `연출 ${animId} 효과음` });
    if (cue.do === 'particles')
      refs.push({ id: particleAssetId(cue.kind), what: `연출 ${animId} 파티클` });
    if (cue.do === 'tool_visit' && cue.burst)
      refs.push({ id: particleAssetId(cue.burst), what: `연출 ${animId} 파티클` });
  }
  refs.push(...useImageRefs(s));
  return refs;
}

function sceneLineRefs(s: Scene): { id: string; what: string }[] {
  const refs: { id: string; what: string }[] = [];
  for (const [key, id] of Object.entries(s.lines)) refs.push({ id, what: `lines.${key}` });
  for (const [no, id] of Object.entries(s.outro_next ?? {}))
    refs.push({ id, what: `outro_next.${no}` });
  if (s.goal) refs.push({ id: s.goal.line, what: '끝 그림(goal)' });
  refs.push(...useLineRefs(s));
  const hintSets = [
    ...(s.hints ? [s.hints] : []),
    ...Object.values(s.steps).flatMap((st) => (st.hints ? [st.hints] : [])),
  ];
  for (const h of hintSets) {
    if (h[0].line) refs.push({ id: h[0].line, what: '힌트 1단계' });
    refs.push({ id: h[1].line, what: '힌트 2단계' });
    if (h[2].line) refs.push({ id: h[2].line, what: '힌트 3단계' });
  }
  for (const m of s.missions) refs.push(...missionLineRefs(m));
  for (const { animId, cue } of allCues(s)) {
    if (cue.do === 'line') refs.push({ id: cue.id, what: `연출 ${animId}` });
  }
  return refs;
}

function ruleD(p: Project, add: Add, lines: LineBook): void {
  const assetIds = new Set(p.assets.map((a) => a.id));
  const missingAsset = (id: string, what: string, where: string, file?: string) => {
    if (assetIds.has(id)) return;
    add({
      code: 'D1',
      level: 'error',
      where,
      file,
      message: `${what}의 자산 "${id}" 파일이 assets/에 없어요.`,
      fix: '그림이면 npm run make-placeholders 로 임시 그림을 만들거나 파일을 넣어 주세요.',
    });
  };
  const missingLine = (id: string, what: string, where: string, file?: string) => {
    if (lines.resolve(id).length > 0) return;
    add({
      code: 'D2',
      level: 'error',
      where,
      file,
      message: `${what}의 대사 "${id}"가 대사표에 없어요.`,
      fix: 'content/lines/ 의 CSV에 그 대사 ID 줄을 넣어 주세요.',
    });
  };

  // 엔진 공용
  for (const id of REQUIRED_ASSETS) missingAsset(id, '엔진 공용 그림', id);
  for (const id of Object.values(ENGINE_SFX)) missingAsset(id, '엔진 효과음', id);
  for (const id of [...Object.values(COMMON_LINES), ...BOOGI_TAP_LINES])
    missingLine(id, '엔진 공용 대사', id, 'content/lines/common.csv');
  if (!p.fallbacks) {
    add({
      code: 'D3',
      level: 'error',
      where: 'content/common/fallbacks.json',
      message: '공통 반응 파일이 없어요.',
    });
  } else {
    const fb = p.fallbacks.data;
    for (const [kind, anim] of Object.entries(fb.by_kind)) {
      if (!fb.anims[anim])
        add({
          code: 'D3',
          level: 'error',
          where: `fallbacks.by_kind.${kind}`,
          file: p.fallbacks.file,
          message: `연출 "${anim}"이 없어요.`,
        });
    }
    for (const [kind, anim] of Object.entries(fb.by_kind_thing ?? {})) {
      if (!fb.anims[anim])
        add({
          code: 'D3',
          level: 'error',
          where: `fallbacks.by_kind_thing.${kind}`,
          file: p.fallbacks.file,
          message: `연출 "${anim}"이 없어요.`,
        });
    }
    for (const key of ['bare_hand', 'pickup'] as const) {
      if (!fb.anims[fb[key]])
        add({
          code: 'D3',
          level: 'error',
          where: `fallbacks.${key}`,
          file: p.fallbacks.file,
          message: `연출 "${fb[key]}"이 없어요.`,
        });
    }
    for (const [animId, cues] of Object.entries(fb.anims)) {
      for (const cue of cues) {
        if (cue.do === 'line') missingLine(cue.id, `공통 반응 ${animId}`, animId, p.fallbacks.file);
        if (cue.do === 'sfx') missingAsset(cue.id, `공통 반응 ${animId}`, animId, p.fallbacks.file);
        if (cue.do === 'particles')
          missingAsset(particleAssetId(cue.kind), `공통 반응 ${animId}`, animId, p.fallbacks.file);
        const ref =
          'obj' in cue ? cue.obj : 'to' in cue ? cue.to : 'at' in cue ? cue.at : undefined;
        if (ref !== undefined && ref !== '$target') {
          add({
            code: 'D3',
            level: 'error',
            where: animId,
            file: p.fallbacks.file,
            message: `공통 반응은 장면 물체 대신 "$target"만 가리킬 수 있어요 (지금 "${ref}").`,
          });
        }
      }
    }
  }

  for (const { file, data: s } of p.scenes) {
    for (const r of sceneAssetRefs(s)) missingAsset(r.id, r.what, s.id, file);
    for (const r of sceneLineRefs(s)) missingLine(r.id, r.what, s.id, file);

    // D3 장면 안 연결
    const tools = new Map(s.tools.map((t) => [t.id, t]));
    const objects = new Map(s.objects.map((o) => [o.id, o]));
    const anims = new Set(Object.keys(s.anims));
    const err = (message: string) =>
      add({ code: 'D3', level: 'error', where: s.id, file, message });
    const dup = (kind: string, ids: string[]) => {
      const seen = new Set<string>();
      for (const id of ids) {
        if (seen.has(id)) err(`${kind} ID "${id}"가 두 번 있어요.`);
        seen.add(id);
      }
    };
    dup(
      '도구',
      s.tools.map((t) => t.id),
    );
    dup(
      '물체',
      s.objects.map((o) => o.id),
    );
    dup(
      '답',
      s.answers.map((a) => a.id),
    );
    dup(
      '미션',
      s.missions.map((m) => m.id),
    );
    const needAnim = (id: string | undefined, what: string) => {
      if (id && !anims.has(id)) err(`${what}의 연출 "${id}"가 anims에 없어요.`);
    };
    const needTool = (id: string, what: string) => {
      if (!tools.has(id)) err(`${what}의 도구 "${id}"가 tools에 없어요.`);
    };
    const needObj = (id: string, what: string, roles?: SceneObject['role'][]) => {
      const o = objects.get(id);
      if (!o) err(`${what}의 물체 "${id}"가 objects에 없어요.`);
      else if (roles && !roles.includes(o.role))
        err(`${what}의 "${id}"는 ${roles.join('/')} 역할이어야 해요 (지금 ${o.role}).`);
    };
    for (const t of s.tools)
      if (t.found_at) needObj(t.found_at, `도구 ${t.id}의 숨김 자리`, ['hide_spot']);
    for (const c of s.combos) {
      needTool(c.a, '조합');
      needTool(c.b, '조합');
      needTool(c.result, '조합 결과');
      needAnim(c.anim, '조합');
      if (!tools.get(c.result)?.made)
        err(`조합 결과 "${c.result}"는 도구 목록에 "made": true 로 있어야 해요.`);
    }
    for (const t of s.tools) {
      if (t.made && !s.combos.some((c) => c.result === t.id))
        err(`"${t.id}"는 made인데 만드는 조합이 없어요.`);
    }
    for (const a of s.answers) {
      if (a.tool && a.tool !== 'hand') needTool(a.tool, `답 ${a.id}`);
      if (a.target) needObj(a.target, `답 ${a.id}`, ['target']);
      // 조작 답 (v0.18): draw:<그리기 받침>, roll:<대상> — 굴리기 목표는 그 장면 tilt_roll의 goal이어야
      if (a.via?.startsWith('draw:')) needObj(a.via.slice(5), `답 ${a.id}`, ['draw_target']);
      if (a.via?.startsWith('roll:')) {
        const goal = a.via.slice(5);
        needObj(goal, `답 ${a.id}`, ['target']);
        const rolls = interactionUses(s).filter((u) => u.type === 'tilt_roll');
        if (!rolls.some((u) => u.goal === goal))
          err(
            `답 ${a.id}의 "roll:${goal}"을 낼 기울여 굴리기(tilt_roll, goal "${goal}")가 단계에 없어요.`,
          );
      }
      needAnim(a.anim, `답 ${a.id}`);
    }
    for (const o of s.objects) {
      if (o.role === 'target')
        for (const a of bareAnims(o)) needAnim(a, `물체 ${o.id}의 맨손 반응`);
      if (o.role === 'prank' || o.role === 'deco') needAnim(o.anim, `물체 ${o.id}`);
      if (o.role === 'clue') for (const a of o.anims) needAnim(a, `단서 ${o.id}`);
      if (o.role === 'hide_spot') needAnim(o.pickup_anim, `숨김 자리 ${o.id}의 줍기 연출`);
      if (o.role === 'target' && o.voice && !(o.voice in p.config.voice.speakers))
        err(`물체 ${o.id}의 voice "${o.voice}"는 config voice.speakers에 없어요.`);
    }
    const hintSets = [
      ...(s.hints ? [s.hints] : []),
      ...Object.values(s.steps).flatMap((st) => (st.hints ? [st.hints] : [])),
    ];
    for (const h of hintSets) {
      needObj(h[0].look, '힌트 1단계');
      needObj(h[1].point, '힌트 2단계');
      needTool(h[2].glow, '힌트 3단계');
    }
    for (const [stepId, st] of Object.entries(s.steps)) needAnim(st.done_anim, `단계 ${stepId}`);
    if (s.fallback)
      for (const [kind, anim] of Object.entries(s.fallback)) needAnim(anim, `공통 반응 ${kind}`);
    const flowItems = s.flow.map(parseFlowItem);
    const inFlow = (kind: string, name = '') =>
      flowItems.some((it) => it.kind === kind && it.name === name);
    for (const [i, it] of flowItems.entries()) {
      const item = s.flow[i];
      if (it.kind === 'line' && it.name && !s.lines[it.name])
        err(`flow "${item}": lines에 "${it.name}"이 없어요.`);
      if (it.kind === 'play' && it.name && !s.steps[it.name])
        err(`flow "${item}": steps에 "${it.name}"이 없어요.`);
      if (it.kind === 'mission' && it.name && !s.missions.some((m) => m.id === it.name))
        err(`flow "${item}": missions에 "${it.name}"이 없어요.`);
      if (it.kind === 'anim' && it.name && !s.anims[it.name])
        err(`flow "${item}": anims에 "${it.name}"이 없어요.`);
      if (it.kind === 'outro_next' && !s.outro_next)
        err(`flow "${item}": 장면 JSON에 outro_next(장소 번호 → 끝 대사)가 없어요.`);
      if (it.kind === 'goal' && !s.goal)
        err(`flow "${item}": 장면 JSON에 goal(끝 그림: 대사와 목적지 자리)이 없어요.`);
      if (it.kind === 'demo' && it.name === 'bag' && !s.demos?.bag)
        err(`flow "${item}": 장면 JSON에 demos.bag(가방 시범 도구·대상)이 없어요.`);
      if (it.kind === 'demo' && it.name === 'tilt' && !s.demos?.tilt)
        err(`flow "${item}": 장면 JSON에 demos.tilt(기울이기 시범 연출)이 없어요.`);
    }
    for (const stepId of Object.keys(s.steps)) {
      if (!inFlow('play', stepId)) err(`단계 "${stepId}"가 flow에 없어요.`);
    }
    // 시범 (v0.15): 부르는 도구·물체·연출이 있어야
    const d = s.demos;
    if (d?.bag) {
      needTool(d.bag.tool, '가방 시범');
      needObj(d.bag.target, '가방 시범', ['target']);
      if (!inFlow('demo', 'bag')) err('demos.bag이 있는데 flow에 "demo:bag"이 없어요.');
    }
    if (d?.combine) {
      needTool(d.combine.tool, '합치기 시범');
      needTool(d.combine.onto, '합치기 시범');
      for (const t of d.combine.after_used) needTool(t, '합치기 시범 after_used');
    }
    if (d?.draw) needAnim(d.draw.anim, '그리기 시범');
    if (d?.tilt) {
      needAnim(d.tilt.anim, '기울이기 시범');
      if (!inFlow('demo', 'tilt')) err('demos.tilt이 있는데 flow에 "demo:tilt"이 없어요.');
    }
    for (const m of s.missions) {
      if (!inFlow('mission', m.id)) err(`미션 "${m.id}"가 flow에 없어요.`);
    }
    if (!inFlow('revive')) err('flow에 "revive"(색 복원)가 없어요.');
    if (s.outro_next) {
      const places = p.chapters.find((c) => c.data.id === s.chapter)?.data.map.places ?? [];
      for (const no of Object.keys(s.outro_next)) {
        if (!places.some((pl) => pl.scene_no === Number(no)))
          err(`outro_next "${no}": 지도에 ${no}번 장소가 없어요.`);
      }
    }
    for (const st of Object.values(s.steps)) {
      for (const use of st.interactions) {
        if (use.type === 'tap_go' && typeof use.target === 'string')
          needObj(use.target, `콕 누르기 조작`);
        // v0.18: 스티커 놓는 자리·반응 물체·끝 연출, 더하기 카드의 깨는 사람
        if (use.type === 'place_sticker') {
          for (const key of ['zone', 'react'] as const)
            if (typeof use[key] === 'string') needObj(use[key] as string, `스티커 놓기 ${key}`);
          for (const key of ['wake_anim', 'wake_anim_silly'] as const)
            if (typeof use[key] === 'string') needAnim(use[key] as string, `스티커 놓기 ${key}`);
        }
        // v0.18 기울여 굴리기: 공·목표는 대상, 너무 셈 연출
        if (use.type === 'tilt_roll') {
          for (const key of ['ball', 'goal'] as const)
            if (typeof use[key] === 'string')
              needObj(use[key] as string, `기울여 굴리기 ${key}`, ['target']);
          if (typeof use.strong_anim === 'string')
            needAnim(use.strong_anim, '기울여 굴리기 strong_anim');
        }
        if (use.type === 'number_cards' && Array.isArray(use.wake))
          for (const w of use.wake) {
            const obj = (w as { obj?: unknown }).obj;
            if (typeof obj === 'string') needObj(obj, '더하기 카드 깨는 사람');
          }
      }
    }
    if (s.idle_clue) needAnim(s.idle_clue.anim, '가만히 단서(idle_clue)');
    for (const { animId, cue } of allCues(s)) {
      if (cue.do === 'set_tap') needAnim(cue.anim, `연출 ${animId} set_tap`);
      if (cue.do === 'give_tool' || cue.do === 'take_tool') needTool(cue.tool, `연출 ${animId}`);
      if (cue.do === 'tool_visit' && cue.tool !== '$tool') needTool(cue.tool, `연출 ${animId}`);
      const ref = 'obj' in cue ? cue.obj : 'to' in cue ? cue.to : 'at' in cue ? cue.at : undefined;
      if (typeof ref === 'string' && ref !== '$target' && ref !== '$hero')
        needObj(ref, `연출 ${animId}`);
      // v0.18 stop: 멈출 물체는 restless(멈춘 장면에서도 움직이는 물체)여야
      if (cue.do === 'stop') {
        const o = objects.get(cue.obj);
        if (o && !('restless' in o && o.restless))
          err(`연출 ${animId}: stop으로 멈출 "${cue.obj}"에 restless 움직임이 없어요.`);
      }
      // v0.18 move: 옮길 곳·같이 옮겨지는 것도 물체여야 (자리 {x,y}·"$hero"·"$home"은 빼고)
      if (cue.do === 'move') {
        if (typeof cue.to === 'string' && !cue.to.startsWith('$'))
          needObj(cue.to, `연출 ${animId} move 옮길 곳`);
        if (cue.with && !cue.with.startsWith('$')) needObj(cue.with, `연출 ${animId} move with`);
        for (const r of [cue.obj, cue.with])
          if (r && objects.get(r)?.role === 'draw_target')
            err(`연출 ${animId}: 그리기 받침 "${r}"은 옮길 수 없어요.`);
      }
    }
    if (p.chapters.every((c) => c.data.id !== s.chapter)) {
      err(`챕터 "${s.chapter}"의 chapter.json이 없어요.`);
    }

    // D5·D6 조작 방식 이름과 내용 칸
    for (const use of interactionUses(s)) {
      const info = INTERACTIONS[use.type];
      if (!info) {
        add({
          code: 'D5',
          level: 'error',
          where: s.id,
          file,
          message: `"${use.type}"라는 조작 방식은 없어요.`,
        });
        continue;
      }
      if (!info.ready) {
        add({
          code: 'D5',
          level: 'error',
          where: s.id,
          file,
          message: `"${use.type}"(${info.title}) 조작은 아직 엔진에 없어요.`,
          fix: '설계안을 먼저 고치고 플러그인을 추가해야 해요 (14절).',
        });
        continue;
      }
      const variant = use.variant ?? 'basic';
      if (!info.variants.includes(variant)) {
        add({
          code: 'D5',
          level: 'error',
          where: s.id,
          file,
          message: `"${use.type}"의 변형 "${variant}"은 없어요. 쓸 수 있는 변형: ${info.variants.join(', ')}`,
        });
      }
      const { type: _t, variant: _v, ...params } = use;
      const r = info.params.safeParse(params);
      if (!r.success) {
        for (const issue of r.error.issues) {
          const numeric =
            issue.code === 'unrecognized_keys' &&
            issue.keys.some((k) => typeof (params as Record<string, unknown>)[k] === 'number');
          add({
            code: numeric ? 'D6' : 'D5',
            level: 'error',
            where: s.id,
            file,
            message: numeric
              ? `"${use.type}"에 판정 숫자 칸(${issue.code === 'unrecognized_keys' ? issue.keys.join(', ') : ''})이 있어요. 시간·허용 범위·크기 숫자는 config/game.json5에만 둬요.`
              : `"${use.type}" 내용 칸이 맞지 않아요: ${issue.path.join('.')} ${issue.message}`,
          });
        }
      }
    }
  }

  // D4 대사표 형식
  const seenIds = new Map<string, string>();
  const speeds = Object.keys(p.config.voice.speed);
  const speakers = Object.keys(p.config.voice.speakers);
  for (const t of p.lineTables) {
    const headerOk =
      t.header.length === LINE_COLUMNS.length &&
      LINE_COLUMNS.every((c, i) => t.header[i]?.trim() === c);
    if (!headerOk) {
      add({
        code: 'D4',
        level: 'error',
        where: t.file,
        file: t.file,
        message: `대사표 첫 줄(칸 이름)이 설계안 6-5절과 달라요. 이 ${LINE_COLUMNS.length}칸이어야 해요: ${LINE_COLUMNS.join(', ')}`,
      });
    }
    for (const b of t.badRows) {
      add({
        code: 'D4',
        level: 'error',
        where: `${t.file} ${b.line}번째 줄`,
        file: t.file,
        message: `칸이 ${b.cellCount}개예요. ${LINE_COLUMNS.length}칸이어야 해요 (쉼표가 든 대사는 큰따옴표로 감싸요).`,
      });
    }
    const fileScope = t.file.match(/([^/]+)\.csv$/)?.[1] ?? '';
    for (const r of t.rows) {
      const at = `${t.file} ${r.line}번째 줄`;
      const e = (message: string) =>
        add({ code: 'D4', level: 'error', where: r.id || at, file: at, message });
      const piece = NUMBER_PIECE.test(r.id);
      if (!piece && !/^vo_(common|ch\d{2})_[a-z0-9_]+$/.test(r.id))
        e('대사 ID는 vo_common_…, vo_chNN_…, 숫자 조각 vo_num_N 모양이에요.');
      const scope = piece ? 'common' : (r.id.split('_')[1] ?? '');
      if (fileScope && scope !== fileScope) e(`이 대사 ID는 ${scope}.csv에 있어야 해요.`);
      const before = seenIds.get(r.id);
      if (before) e(`대사 ID가 ${before}에도 있어요.`);
      seenIds.set(r.id, at);
      if (!(LINE_SITUATIONS as readonly string[]).includes(situationBase(r.situation))) {
        e(
          `상황 "${r.situation}"은 쓸 수 없어요 (괄호 꼬리는 붙여도 돼요). 쓸 수 있는 값: ${LINE_SITUATIONS.join(', ')}`,
        );
      }
      if (!speakers.includes(r.speaker))
        e(
          `화자 "${r.speaker}"는 config voice.speakers에 없어요. 쓸 수 있는 값: ${speakers.join(', ')}`,
        );
      if (!(RECORD_PRIORITIES as readonly string[]).includes(r.priority))
        e(
          `녹음 순위 "${r.priority}"는 쓸 수 없어요. 쓸 수 있는 값: ${RECORD_PRIORITIES.join(', ')}`,
        );
      if (r.text.includes(NAME_SLOT) && r.priority !== '녹음 안 함')
        e('이름이 든 대사는 녹음하지 않아요 — 녹음 순위를 "녹음 안 함"으로 해 주세요.');
      if (!speeds.includes(r.speed))
        e(`속도 "${r.speed}"은 쓸 수 없어요. 쓸 수 있는 값: ${speeds.join(', ')}`);
      if (!r.text) e('대사 칸이 비어 있어요.');
      if (!r.subtitle) e('자막 칸이 비어 있어요.');
      const m = r.id.match(/^vo_ch(\d{2})_s(\d)_/);
      if (m) {
        const no = `${Number(m[1])}-${m[2]}`;
        if (r.scene !== no && !r.scene.startsWith(`${no} `))
          e(`장면 칸은 "${no}" 또는 "${no} 장면 이름"이어야 해요 (지금 "${r.scene}").`);
      } else if (piece) {
        if (r.scene !== '숫자 조각')
          e(`숫자 조각의 장면 칸은 "숫자 조각"이에요 (지금 "${r.scene}").`);
      } else if (!(COMMON_SCENE_LABELS as readonly string[]).includes(r.scene)) {
        e(
          `공용 대사의 장면 칸은 ${COMMON_SCENE_LABELS.join(' · ')} 중 하나예요 (지금 "${r.scene}").`,
        );
      }
    }
  }
}

/**
 * D7 안 쓰는 대사 (설계안 6-5절, PR-A1): 장면 JSON·엔진 공용 목록 어디서도 안 부르는 대사는 경고.
 * 장면 파일이 아직 없는 장면(1-1·1-3·1-5, 프롤로그)의 대사는 "아직 안 쓰는 대사"로 줄 수만 참고로 알린다.
 * 숫자 조각(vo_num_N)은 엔진이 번호로 만들어 부르므로 쓰는 것으로 본다.
 */
/** 장면 파일이 있는 장면: "ch01_s2" 꼴 */
function sceneKeys(p: Project): Set<string> {
  const keys = new Set(p.scenes.map(({ data: s }) => `${s.chapter}_s${s.scene_no}`));
  // 이야기(프롤로그 ch01_s0_prologue)도 그 번호의 장면이 있는 것으로 본다
  for (const { data: st } of p.stories) {
    const m = st.id.match(/^(ch\d{2})_s(\d)_/);
    if (m) keys.add(`${m[1]}_s${m[2]}`);
  }
  return keys;
}

/** 장면 파일이 아직 없는 장면의 대사인가 (vo_ch01_s3_… 인데 1-3 장면 파일이 없음) */
function notYetLine(id: string, have: Set<string>): boolean {
  const m = id.match(/^vo_(ch\d{2})_s(\d)_/);
  return !!m && !have.has(`${m[1]}_s${m[2]}`);
}

function ruleD7(p: Project, add: Add, lines: LineBook): void {
  const used = new Set<string>();
  const use = (ref: string) => {
    for (const r of lines.resolve(ref)) used.add(r.id);
    for (const r of lines.resolve(`${ref}_name`)) used.add(r.id);
  };
  for (const id of [...Object.values(COMMON_LINES), ...BOOGI_TAP_LINES]) use(id);
  for (const { data: s } of p.scenes) for (const r of sceneLineRefs(s)) use(r.id);
  for (const cues of Object.values(p.fallbacks?.data.anims ?? {}))
    for (const cue of cues) if (cue.do === 'line') use(cue.id);
  for (const { data: st } of p.stories)
    for (const cue of st.flow) if (cue.do === 'say') use(cue.id);
  const haveScene = sceneKeys(p);
  const notYet = new Map<string, { label: string; ids: string[] }>();
  const unused = new Map<string, string[]>();
  for (const r of lines.rows) {
    if (used.has(r.id) || NUMBER_PIECE.test(r.id)) continue;
    const m = r.id.match(/^vo_(ch\d{2})_s(\d)_/);
    if (m && notYetLine(r.id, haveScene)) {
      const key = `${m[1]}_s${m[2]}`;
      const b = notYet.get(key) ?? { label: r.scene, ids: [] };
      b.ids.push(r.id);
      notYet.set(key, b);
      continue;
    }
    unused.set(r.file, [...(unused.get(r.file) ?? []), r.id]);
  }
  for (const [file, ids] of unused) {
    add({
      code: 'D7',
      level: 'warn',
      where: file,
      file,
      message: `아무 데서도 안 부르는 대사 ${ids.length}줄: ${ids.join(', ')}`,
      fix: '장면 JSON에서 부르거나, 필요 없는 대사면 지워 주세요. (다시 하기 장치 대사는 PR-B1에서 씀)',
    });
  }
  for (const [key, b] of [...notYet].sort()) {
    add({
      code: 'D7',
      level: 'info',
      where: b.label,
      message: `장면 파일(${key})이 아직 없어서 안 쓰는 대사 ${b.ids.length}줄 — 장면이 생기면 씀`,
    });
  }
}

// ───────────────────────── E. 대사·자막 원칙 ─────────────────────────

function ruleE(p: Project, add: Add, lines: LineBook): void {
  const haveScene = sceneKeys(p);
  const { subtitle, check } = p.config;
  // E1: 문제·둘러보기·시범·힌트 대사에 정답 도구 이름 금지
  const allToolNames = new Map<string, Set<string>>(); // 장면 접두 → 이름들
  for (const { data: s } of p.scenes) {
    const ids = answerToolIds(s);
    const names = new Set(s.tools.filter((t) => ids.has(t.id)).map((t) => t.name));
    allToolNames.set(`vo_${s.chapter}_s${s.scene_no}_`, names);
  }
  const everyName = new Set([...allToolNames.values()].flatMap((n) => [...n]));
  const sceneLineIds = new Map<string, Set<string>>();
  for (const { data: s } of p.scenes) {
    const prefix = `vo_${s.chapter}_s${s.scene_no}_`;
    const set = new Set<string>();
    for (const key of ['intro', 'problem', 'look', 'demo']) {
      const ref = s.lines[key];
      if (ref) for (const r of lines.resolve(ref)) set.add(r.id);
    }
    for (const h of [
      ...(s.hints ? [s.hints] : []),
      ...Object.values(s.steps).flatMap((st) => (st.hints ? [st.hints] : [])),
    ]) {
      if (h[0].line) for (const r of lines.resolve(h[0].line)) set.add(r.id);
      for (const r of lines.resolve(h[1].line)) set.add(r.id);
      if (h[2].line) for (const r of lines.resolve(h[2].line)) set.add(r.id);
    }
    sceneLineIds.set(prefix, set);
  }
  for (const r of lines.rows) {
    const at = `${r.file} ${r.line}번째 줄`;
    let names: Set<string> | undefined;
    if (r.id.startsWith('vo_common_')) {
      if (NO_TOOL_NAME_SITUATIONS.has(situationBase(r.situation))) names = everyName;
    } else {
      for (const [prefix, n] of allToolNames) {
        if (!r.id.startsWith(prefix)) continue;
        if (
          NO_TOOL_NAME_SITUATIONS.has(situationBase(r.situation)) ||
          sceneLineIds.get(prefix)?.has(r.id)
        )
          names = n;
      }
    }
    for (const name of names ?? []) {
      if (r.text.includes(name) || r.subtitle.includes(name)) {
        add({
          code: 'E1',
          level: 'error',
          where: r.id,
          file: at,
          message: `${r.situation} 대사에 정답 도구 이름 "${name}"이 들어 있어요.`,
          fix: '도구 이름을 빼고 생각할 거리만 남겨 주세요. (예: "저 땅속에 누가 살까?")',
        });
      }
    }
  }

  const rowIds = new Set(lines.rows.map((r) => r.id));
  for (const r of lines.rows) {
    const at = `${r.file} ${r.line}번째 줄`;
    // E2 자막 길이 — 장면 파일이 아직 없는 장면의 대사는 경고로만 (장면이 생기면 오류로 돌아옴)
    const subLen = subtitleLength(r.subtitle);
    if (subLen > subtitle.max_chars) {
      const later = notYetLine(r.id, haveScene);
      add({
        code: 'E2',
        level: later ? 'warn' : 'error',
        where: r.id,
        file: at,
        message: `자막이 ${subLen}자예요 (띄어쓰기 빼고, 영어·숫자는 반 칸). ${subtitle.max_chars}자를 넘으면 안 돼요.${later ? ' (장면 파일이 아직 없어서 지금은 경고 — 장면을 만들 때 고쳐야 해요)' : ''}`,
      });
    } else if (subLen > subtitle.warn_chars) {
      add({
        code: 'E2',
        level: 'warn',
        where: r.id,
        file: at,
        message: `자막이 ${subLen}자예요 (띄어쓰기 빼고, 영어·숫자는 반 칸). ${subtitle.warn_chars}자 안팎이 좋아요.`,
      });
    }
    // E3 대사 길이
    const textLen = visibleLength(r.text);
    if (textLen > p.config.lines.warn_chars) {
      add({
        code: 'E3',
        level: 'warn',
        where: r.id,
        file: at,
        message: `대사가 ${textLen}자예요. ${p.config.lines.warn_chars}자 안팎이 좋아요 (5초 안에 끝나게).`,
      });
    }
    // E4 금지 낱말
    for (const word of check.banned_words) {
      if (r.text.includes(word) || r.subtitle.includes(word)) {
        add({
          code: 'E4',
          level: 'error',
          where: r.id,
          file: at,
          message: `금지 낱말 "${word}"이 들어 있어요. "틀렸어" 같은 말은 쓰지 않아요.`,
        });
      }
    }
    // E5 이름 자리
    const hasSlot = r.text.includes(NAME_SLOT) || r.subtitle.includes(NAME_SLOT);
    if (hasSlot && r.situation !== '이름') {
      add({
        code: 'E5',
        level: 'error',
        where: r.id,
        file: at,
        message: `${NAME_SLOT}가 든 대사는 상황이 "이름"이어야 해요.`,
      });
    }
    if (r.situation === '이름') {
      if (!hasSlot)
        add({
          code: 'E5',
          level: 'error',
          where: r.id,
          file: at,
          message: `상황이 "이름"이면 대사에 ${NAME_SLOT} 자리가 있어야 해요.`,
        });
      const base = r.id.replace(/_name(_\d{2})?$/, '');
      if (base === r.id) {
        add({
          code: 'E5',
          level: 'error',
          where: r.id,
          file: at,
          message: '이름 대사 ID는 _name 으로 끝나요 (예: vo_ch01_s2_praise_name).',
        });
      } else if (lines.resolve(base).length === 0 && !rowIds.has(base)) {
        add({
          code: 'E5',
          level: 'error',
          where: r.id,
          file: at,
          message: `이름 없이 쓸 대체 대사 "${base}"가 없어요. 이름을 모를 때 쓸 대사가 꼭 있어야 해요.`,
        });
      }
      for (const a of p.assets) {
        if (
          a.path.startsWith('audio/') &&
          (a.id === r.id || a.id.startsWith(`${r.id.replace(/_\d{2}$/, '')}`))
        ) {
          add({
            code: 'E5',
            level: 'error',
            where: `assets/${a.path}`,
            message:
              '이름이 든 대사의 음성 파일은 저장소에 넣으면 안 돼요 (공개 저장소). 태블릿에만 넣어요.',
          });
        }
      }
    }
    // E6 물음표
    if (QUESTION_SITUATIONS.has(situationBase(r.situation)) && !/[?？][\s"”…]*$/.test(r.text)) {
      add({
        code: 'E6',
        level: 'warn',
        where: r.id,
        file: at,
        message: `${r.situation} 대사는 질문(?)으로 끝나면 좋아요 (기획안 3장).`,
      });
    }
  }
}

// ───────────────────────── F. 장면 구성 ─────────────────────────

/** 점 p에서 선분 a–b까지 거리 */
function segDistance(
  q: { x: number; y: number },
  a: { x: number; y: number },
  b: { x: number; y: number },
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / len2));
  return Math.hypot(q.x - (a.x + t * dx), q.y - (a.y + t * dy));
}

/** F11: 시범 손이 정답을 보여 주는지 (가방 시범 조합, 합치기 시범 짝, 그리기 시범 선) */
export function demoProblems(s: Scene, anchorRadius: number): string[] {
  const out: string[] = [];
  const d = s.demos;
  if (!d) return out;
  const start = new Set(
    bagTools(s)
      .filter((t) => !t.found_at)
      .map((t) => t.id),
  );
  if (d.bag) {
    const win = good(s).find((a) => a.tool === d.bag?.tool && a.target === d.bag?.target);
    if (win)
      out.push(
        `가방 시범(${d.bag.tool} → ${d.bag.target})이 정답 "${win.id}"를 보여 줘요. 정답이 아닌 조합으로 바꿔 주세요.`,
      );
    if (!start.has(d.bag.tool))
      out.push(`가방 시범 도구 "${d.bag.tool}"는 처음부터 가방에 있는 도구여야 해요.`);
  }
  if (d.combine) {
    const { tool, onto } = d.combine;
    const combo = s.combos.find(
      (c) => (c.a === tool && c.b === onto) || (c.a === onto && c.b === tool),
    );
    if (combo)
      out.push(
        `합치기 시범(${tool} + ${onto})이 진짜 조합 "${combo.result}"를 보여 줘요. 안 붙는 짝으로 바꿔 주세요.`,
      );
    for (const t of [tool, onto])
      if (!start.has(t)) out.push(`합치기 시범 도구 "${t}"는 처음부터 가방에 있는 도구여야 해요.`);
  }
  if (d.tilt) {
    // 기울이기 시범은 정답이 아닌 것을: 굴리는 공·목표를 움직이거나 보여 주면 안 됨 (story-ch01 10절)
    const roll = new Set(
      interactionUses(s)
        .filter((u) => u.type === 'tilt_roll')
        .flatMap((u) => [u.ball, u.goal])
        .filter((x): x is string => typeof x === 'string'),
    );
    for (const cue of s.anims[d.tilt.anim] ?? []) {
      const refs = ['obj' in cue ? cue.obj : undefined, 'at' in cue ? cue.at : undefined];
      for (const r of refs)
        if (typeof r === 'string' && roll.has(r))
          out.push(
            `기울이기 시범이 굴리기 정답의 "${r}"를 움직여요. 정답이 아닌 것(거미·실패)을 보여 주세요.`,
          );
    }
  }
  if (d.draw) {
    const anchors = s.objects.filter((o) => o.role === 'draw_target');
    for (const cue of s.anims[d.draw.anim] ?? []) {
      if (cue.do !== 'hand_draw') continue;
      for (const q of cue.path) {
        for (const o of anchors) {
          if (o.role !== 'draw_target') continue;
          if (segDistance(q, o.a, o.b) <= anchorRadius)
            out.push(
              `그리기 시범 선의 점 (${q.x}, ${q.y})이 받침 "${o.id}" 사이 길에 너무 가까워요 (받침 반지름 ${anchorRadius}px 안). 정답 자리를 그려 보이면 안 돼요.`,
            );
        }
      }
    }
  }
  return out;
}

function ruleF(p: Project, add: Add, lines: LineBook): void {
  const { check, mission } = p.config;
  for (const { file, data: s } of p.scenes) {
    const e = (code: string, message: string, level: 'error' | 'warn' = 'error') =>
      add({ code, level, where: s.id, file, message });
    const silly = s.answers.filter((a) => a.kind === 'silly').length;
    const tools = toolScene(s);
    if (tools && silly < check.min_silly)
      e('F1', `엉뚱한 답이 ${silly}개예요. ${check.min_silly}개 이상 있어야 해요.`);
    // 장난 포인트 = 장난 물체 + 장난 포인트를 겸하는 물체 (prank_point, v0.18 1-1)
    const pranks = s.objects.filter(
      (o) => o.role === 'prank' || ('prank_point' in o && o.prank_point),
    ).length;
    if (pranks < check.prank_min || pranks > check.prank_max) {
      e('F2', `장난 포인트가 ${pranks}개예요. ${check.prank_min}~${check.prank_max}개여야 해요.`);
    }
    const bag = bagTools(s);
    if (tools && (bag.length < check.tools_min || bag.length > check.tools_max)) {
      e(
        'F3',
        `가방 도구가 ${bag.length}개예요. ${check.tools_min}~${check.tools_max}개가 좋아요.`,
        'warn',
      );
    }
    // F11 시범이 정답을 보여 주지 않는다 (기획안 v0.15 R2, 설계안 5-2절 ③)
    for (const m of demoProblems(s, p.config.draw_connect.anchor_radius_px)) e('F11', m);
    // F9 가방 칸이 모든 도구(시작·숨은·만드는 도구)를 담을 수 있다 — 칸은 도구마다 고정
    if (s.tools.length > p.config.bag.slots) {
      e(
        'F9',
        `도구가 모두 ${s.tools.length}개(숨은·만드는 도구 포함)인데 가방 칸은 ${p.config.bag.slots}칸이에요.`,
      );
    }
    // F10 숫자 카드에 맞는 조합이 하나 이상 있다 (없으면 부기도 도와줄 수 없음)
    for (const u of interactionUses(s)) {
      if (u.type !== 'number_cards') continue;
      const cards = Array.isArray(u.cards) ? u.cards.map(Number) : [];
      const variant = (u.variant ?? 'run') as CardVariant;
      // 만들 합: target_sum 하나, 또는 targets 목록 (다시 할 때 섞음, v0.18 1-5)
      const sums: (number | undefined)[] = Array.isArray(u.targets)
        ? u.targets.map(Number)
        : [typeof u.target_sum === 'number' ? u.target_sum : undefined];
      for (const sum of sums) {
        if (variant === 'sum' && sum === undefined) {
          e('F10', '합 카드(sum)인데 target_sum 또는 targets(만들 합)가 없어요.');
        } else if (!findValidPick(cards, variant, Number(u.pick), sum)) {
          e(
            'F10',
            `숫자 카드 [${cards.join(', ')}]에서 ${u.pick}장으로 ${sum ?? ''} 맞는 조합이 없어요.`,
          );
        }
      }
    }
    const used = answerToolIds(s);
    const unused = bag.filter((t) => !used.has(t.id)).length;
    if (tools && (unused < check.unused_tools_min || unused > check.unused_tools_max)) {
      e(
        'F3',
        `정답에 안 쓰는 도구가 ${unused}개예요. ${check.unused_tools_min}~${check.unused_tools_max}개가 좋아요 (엉뚱한 답 재료).`,
        'warn',
      );
    }
    // F4 숨은 정답 도구만 장면에서 찾음 (형 결정 4)
    const hiddenTools = answerToolIds(s, ['hidden']);
    const correctTools = answerToolIds(s, ['correct']);
    const found = s.tools.filter((t) => t.found_at);
    if (tools && found.length !== 1) {
      e(
        'F4',
        `장면에서 찾는 도구(found_at)가 ${found.length}개예요. 숨은 정답 도구 1개만 찾게 해요 (형 결정 4).`,
      );
    }
    for (const t of found) {
      if (!hiddenTools.has(t.id) || correctTools.has(t.id)) {
        e('F4', `"${t.id}"는 장면에서 찾는 도구인데 숨은 정답에만 쓰이는 도구가 아니에요.`);
      }
    }
    for (const id of hiddenTools) {
      const t = s.tools.find((x) => x.id === id);
      if (t && !t.found_at && !t.made && !correctTools.has(id)) {
        e('F4', `숨은 정답 도구 "${id}"에 found_at(숨김 자리)이 없어요.`);
      }
    }
    // F5 힌트 3단계 반짝 도구는 처음부터 가방에 있는 정답 도구
    const startBag = new Set(bag.filter((t) => !t.found_at).map((t) => t.id));
    const directCorrect = new Set(
      s.answers
        .filter((a) => a.kind === 'correct' && a.tool && a.tool !== 'hand')
        .map((a) => a.tool as string),
    );
    const solveSteps = Object.entries(s.steps).filter(([, st]) => st.until === 'answer');
    if (toolScene(s) && !s.hints)
      e('F5', '도구 쓰기 장면인데 힌트 3단계(hints)가 없어요.', 'error');
    for (const h of [
      ...(s.hints ? [s.hints] : []),
      ...solveSteps.flatMap(([, st]) => (st.hints ? [st.hints] : [])),
    ]) {
      const glow = h[2].glow;
      if (!directCorrect.has(glow) || !startBag.has(glow)) {
        e('F5', `힌트 3단계에서 반짝일 "${glow}"는 처음부터 가방에 있는 정답 도구여야 해요.`);
      }
    }
    // F6 미션: 문제마다 답이 숫자 돌 범위 안, 답 숫자의 정답 대사, 같이 셀 숫자 조각 (기획안 v0.13)
    for (const m of s.missions) {
      if (!isNumberMission(m)) continue; // 고르기 미션은 아래 F6b
      if (m.problems.length < 2) {
        e(
          'F6',
          `미션 "${m.id}"의 문제가 ${m.problems.length}개라 섞을 수 없어요 (5개 권장).`,
          'warn',
        );
      }
      m.problems.forEach((q, i) => {
        const answer = missionAnswer({ kind: m.kind, a: q.a, b: q.b });
        const what = `미션 "${m.id}" 문제 ${i + 1}(${q.a}${m.kind === 'add' ? '+' : '-'}${q.b})`;
        if (answer < mission.stone_min || answer > mission.stone_max) {
          e(
            'F6',
            `${what}의 답 ${answer}이 숫자 돌 ${mission.stone_min}~${mission.stone_max} 밖이에요.`,
          );
          return;
        }
        if (!m.right[String(answer)])
          e('F6', `${what}의 답 ${answer}에 맞는 정답 대사(right."${answer}")가 없어요.`);
        for (let n = 1; n <= answer; n++) {
          if (lines.resolve(numberPiece(n)).length === 0)
            e('F6', `${what}을 같이 셀 숫자 조각 "${numberPiece(n)}"이 대사표에 없어요.`);
        }
      });
    }
    // F6b 고르기 미션 (v0.18): 고를 것 ID·모양·색이 겹치지 않아야 (같은 것이 둘이면 맞는 게 둘)
    for (const m of s.missions) {
      if (isNumberMission(m)) continue;
      const dup = (keys: string[]) => keys.filter((k, i) => keys.indexOf(k) !== i);
      for (const id of new Set(dup(m.choices.map((c) => c.id))))
        e('F6', `미션 "${m.id}"에 고를 것 "${id}"가 두 번 있어요.`);
      const looks = m.choices.map((c) =>
        m.kind === 'shape' ? `모양 ${c.shape}` : `색 ${c.tint?.toLowerCase()}`,
      );
      for (const k of new Set(dup(looks)))
        e('F6', `미션 "${m.id}"에 ${k}이 둘 이상이에요 — 맞는 게 하나여야 해요.`);
    }
    // F7 맨손 반응
    const handTargets = new Set(s.answers.filter((a) => a.tool === 'hand').map((a) => a.target));
    for (const o of s.objects) {
      if (o.role === 'target' && !o.bare_hand && !handTargets.has(o.id)) {
        e('F7', `대상 "${o.id}"에 맨손 반응(bare_hand)이 없어요. 엔진 기본 반응이 나와요.`, 'warn');
      }
    }
  }
}

// ───────────────────────── G. 움직임·안전 ─────────────────────────

function motionProblems(spec: Record<string, unknown>, preset: string): string[] {
  const info = PRESETS[preset];
  if (!info)
    return [`"${preset}"라는 움직임 프리셋은 없어요. 쓸 수 있는 것: ${readyPresets().join(', ')}`];
  if (!info.ready) return [`"${preset}"(${info.title}) 프리셋은 아직 엔진에 없어요.`];
  const out: string[] = [];
  for (const [k, v] of Object.entries(spec)) {
    if (k === 'preset' || k === 'do' || k === 'obj') continue;
    const range = info.params[k];
    if (!range) {
      out.push(
        `"${preset}" 프리셋에 "${k}" 조절값은 없어요. 쓸 수 있는 것: ${Object.keys(info.params).join(', ')}`,
      );
    } else if (typeof v !== 'number' || v < range[0] || v > range[1]) {
      out.push(`"${preset}"의 ${k}=${String(v)}이 허용 범위 ${range[0]}~${range[1]} 밖이에요.`);
    }
  }
  return out;
}

function readyPresets(): string[] {
  return Object.entries(PRESETS)
    .filter(([, i]) => i.ready)
    .map(([n]) => n);
}

function ruleG(p: Project, add: Add, lines: LineBook): void {
  const { config } = p;
  // 설정값 자체: 준비된 프리셋마다 기본값이 있고 범위 안
  for (const name of readyPresets()) {
    const defaults = config.presets[name];
    const info = PRESETS[name];
    if (!defaults || !info) {
      add({
        code: 'G1',
        level: 'error',
        where: `presets.${name}`,
        file: 'config/game.json5',
        message: `"${name}" 프리셋 기본값이 config에 없어요.`,
      });
      continue;
    }
    for (const k of Object.keys(info.params)) {
      if (defaults[k] === undefined)
        add({
          code: 'G1',
          level: 'error',
          where: `presets.${name}.${k}`,
          file: 'config/game.json5',
          message: '기본값이 없어요.',
        });
    }
    for (const problem of motionProblems(defaults, name))
      add({
        code: 'G1',
        level: 'error',
        where: `presets.${name}`,
        file: 'config/game.json5',
        message: problem,
      });
  }
  // G2 번쩍임
  if (config.hint.glow_per_sec > config.safety.max_flash_per_sec) {
    add({
      code: 'G2',
      level: 'error',
      where: 'hint.glow_per_sec',
      file: 'config/game.json5',
      message: `힌트 반짝임이 초당 ${config.hint.glow_per_sec}번이에요. ${config.safety.max_flash_per_sec}번을 넘으면 안 돼요.`,
    });
  }
  const checkFlash = (
    spec: Record<string, unknown>,
    preset: string,
    where: string,
    file?: string,
  ) => {
    const info = PRESETS[preset];
    const period =
      typeof spec.period_sec === 'number' ? spec.period_sec : config.presets[preset]?.period_sec;
    if (info?.flashes && period && 1 / period > config.safety.max_flash_per_sec) {
      add({
        code: 'G2',
        level: 'error',
        where,
        file,
        message: `"${preset}"가 초당 ${(1 / period).toFixed(1)}번 번쩍여요. ${config.safety.max_flash_per_sec}번을 넘으면 안 돼요.`,
      });
    }
  };

  for (const { file, data: s } of p.scenes) {
    // G1 프리셋 이름·조절값
    const specs: { spec: Record<string, unknown>; preset: string; where: string }[] = [];
    for (const o of s.objects) {
      if ('alive' in o && o.alive)
        specs.push({ spec: o.alive, preset: o.alive.preset, where: `물체 ${o.id}` });
      // 멈춘 장면에서도 움직이는 문제 물체 (v0.18 restless) — 프리셋·조절값·번쩍임은 똑같이 검사
      if ('restless' in o && o.restless)
        specs.push({ spec: o.restless, preset: o.restless.preset, where: `물체 ${o.id} restless` });
    }
    for (const { animId, cue } of allCues(s)) {
      if (cue.do === 'motion')
        specs.push({ spec: cue, preset: cue.preset, where: `연출 ${animId}` });
      if (cue.do === 'show' && cue.preset)
        specs.push({ spec: {}, preset: cue.preset, where: `연출 ${animId}` });
      if (cue.do === 'tool_visit' && cue.preset)
        specs.push({ spec: {}, preset: cue.preset, where: `연출 ${animId}` });
      if (cue.do === 'particles' && !(PARTICLE_KINDS as readonly string[]).includes(cue.kind)) {
        add({
          code: 'G1',
          level: 'error',
          where: s.id,
          file,
          message: `파티클 "${cue.kind}"은 없어요.`,
        });
      }
    }
    for (const { spec, preset, where } of specs) {
      for (const problem of motionProblems(spec, preset))
        add({ code: 'G1', level: 'error', where: `${s.id} ${where}`, file, message: problem });
      checkFlash(spec, preset, `${s.id} ${where}`, file);
    }

    // G3 정답 대상만 유난히 움직이지 않게
    const answerTargets = new Set(s.answers.filter((a) => a.kind !== 'silly').map((a) => a.target));
    const strength = (spec: { preset: string } & Record<string, unknown>): number => {
      const info = PRESETS[spec.preset];
      const key = info?.strength;
      if (!key) return 0;
      const def = config.presets[spec.preset]?.[key] ?? 1;
      const v = typeof spec[key] === 'number' ? (spec[key] as number) : def;
      return key === 'overshoot' ? (v - 1) / Math.max(def - 1, 0.01) : v / (def || 1);
    };
    let maxOther = 0;
    for (const o of s.objects) {
      if (!answerTargets.has(o.id) && 'alive' in o && o.alive)
        maxOther = Math.max(maxOther, strength(o.alive));
    }
    for (const o of s.objects) {
      if (answerTargets.has(o.id) && 'alive' in o && o.alive && strength(o.alive) > maxOther) {
        add({
          code: 'G3',
          level: 'warn',
          where: `${s.id} 물체 ${o.id}`,
          file,
          message: '정답 대상이 다른 물체보다 크게 움직여요. 정답만 튀면 힌트가 돼 버려요.',
        });
      }
    }

    // G4 연출 길이 어림
    const objects = new Map(s.objects.map((o) => [o.id, o]));
    const center = (id: string) => {
      const o = objects.get(id);
      if (!o) return null;
      if (o.role === 'draw_target') return { x: (o.a.x + o.b.x) / 2, y: (o.a.y + o.b.y) / 2 };
      return { x: o.x, y: o.y };
    };
    // 큐는 차례로 실행된다. 단 "line"(대사)은 말을 시작하고 바로 다음 큐로 넘어간다(말하면서 움직임).
    // 연출은 마지막 큐와 마지막 대사가 모두 끝나야 끝난다 (설계안 6-2절).
    const estimate = (cues: Cue[]): number => {
      let t = 0;
      let speechEnd = 0;
      let hero = s.actors.hero;
      for (const cue of cues) {
        if (cue.do === 'motion' || (cue.do === 'show' && cue.preset)) {
          const preset = cue.preset ?? '';
          const spec = cue.do === 'motion' ? (cue as Record<string, unknown>) : {};
          const d = config.presets[preset] ?? {};
          t +=
            (spec.dur_sec as number) ??
            (spec.period_sec as number) ??
            d.dur_sec ??
            d.period_sec ??
            0;
        } else if (cue.do === 'tool_visit') {
          // 나타남(팝) + 프리셋 + 가방으로 날아감
          const d = config.presets[cue.preset ?? ''] ?? {};
          t +=
            (config.presets.pop?.dur_sec ?? 0) +
            (cue.preset ? (d.dur_sec ?? d.period_sec ?? 0) : 0) +
            config.anim.tool_visit_fly_sec;
        } else if (cue.do === 'wait') {
          t += config.anim.wait_sec[cue.len];
        } else if (cue.do === 'line') {
          const row = lines.resolve(cue.id)[0];
          const chars = row ? visibleLength(row.text) : 0;
          const dur = Math.max(config.subtitle.min_show_sec, chars * config.subtitle.sec_per_char);
          const start = speechEnd > 0 ? Math.max(t, speechEnd + config.audio.line_gap_sec) : t;
          speechEnd = start + dur;
        } else if (cue.do === 'hero_scale') {
          t += config.anim.hero_scale_sec;
        } else if (cue.do === 'move') {
          // 어림: 옮길 것의 처음 자리 → 옮길 곳 (자리·물체만 셈, 아니면 0.5초)
          const from = cue.obj === '$hero' ? hero : center(cue.obj);
          const to =
            typeof cue.to === 'object' ? cue.to : cue.to.startsWith('$') ? null : center(cue.to);
          t +=
            from && to
              ? Math.max(
                  0.2,
                  Math.hypot(to.x - from.x, to.y - from.y) / config.anim.move_px_per_sec,
                )
              : 0.5;
          if (cue.obj === '$hero' && to) hero = to;
        } else if (cue.do === 'move_hero' && cue.to !== '$target') {
          const c = center(cue.to);
          if (c) {
            t += Math.hypot(c.x - hero.x, c.y - hero.y) / config.anim.hero_walk_px_per_sec;
            hero = c;
          }
        }
      }
      return Math.max(t, speechEnd);
    };
    for (const a of s.answers) {
      const cues = s.anims[a.anim];
      if (!cues) continue;
      const sec = estimate(cues);
      const [min, max] =
        a.kind === 'silly'
          ? [config.anim.silly_min_sec, config.anim.silly_max_sec]
          : [config.anim.correct_min_sec, config.anim.correct_max_sec];
      if (sec < min || sec > max) {
        add({
          code: 'G4',
          level: 'warn',
          where: `${s.id} 연출 ${a.anim}`,
          file,
          message: `${a.kind === 'silly' ? '엉뚱한 답' : '정답'} 연출이 약 ${sec.toFixed(1)}초예요 (권장 ${min}~${max}초, 어림).`,
        });
      }
    }
  }
}

// ───────────────────────── H. 바깥 연결 없음·엔진 분리 ─────────────────────────

function ruleH(p: Project, add: Add, lines: LineBook): void {
  const URL = /https?:\/\/[^\s"'`)]+/g;
  for (const t of p.rawTexts) {
    for (const m of t.text.matchAll(URL)) {
      add({
        code: 'H1',
        level: 'error',
        where: t.file,
        file: t.file,
        message: `바깥 주소 "${m[0]}"가 들어 있어요. 게임 데이터에는 인터넷 주소를 넣지 않아요.`,
      });
    }
  }
  // H2: 엔진 코드에 장면 내용 ID가 박혀 있으면 안 됨
  const exempt = new Set<string>([...COMMON_REQUIRED_IDS()]);
  const ids = new Set<string>();
  for (const { data: s } of p.scenes) {
    ids.add(s.id);
    for (const t of s.tools) ids.add(t.id);
    for (const o of s.objects) ids.add(o.id);
    for (const a of s.answers) ids.add(a.id);
    for (const m of s.missions) ids.add(m.id);
    for (const k of Object.keys(s.anims)) ids.add(k);
    for (const k of Object.keys(s.steps)) ids.add(k);
  }
  for (const r of lines.rows) ids.add(r.id);
  for (const a of p.assets) ids.add(a.id);
  for (const id of ids) {
    if (id.length < 4 || exempt.has(id)) continue;
    const re = new RegExp(`(['"\`])${id}\\1`);
    for (const src of p.sources) {
      if (re.test(src.text)) {
        add({
          code: 'H2',
          level: 'error',
          where: src.file,
          file: src.file,
          message: `엔진 코드에 장면 내용 ID "${id}"가 박혀 있어요. 엔진은 장면 내용을 몰라야 해요.`,
          fix: '그 값은 장면 JSON이나 대사표에서 읽어 오게 바꿔 주세요.',
        });
      }
    }
  }
}

function COMMON_REQUIRED_IDS(): string[] {
  return [
    ...REQUIRED_ASSETS,
    ...Object.values(ENGINE_SFX),
    ...Object.values(COMMON_LINES),
    ...BOOGI_TAP_LINES,
    ...PARTICLE_KINDS.map((k) => particleAssetId(k)),
  ];
}

// ───────────────────────── S. 이야기 JSON (PR-A2, 설계안 6-7절) ─────────────────────────

function ruleS(p: Project, add: Add, lines: LineBook): void {
  const assetIds = new Set(p.assets.map((a) => a.id));
  for (const { file, data: s } of p.stories) {
    const err = (message: string) =>
      add({ code: 'S1', level: 'error', where: s.id, file, message });
    const objIds = new Set(s.objects.map((o) => o.id));
    const needAsset = (id: string, what: string) => {
      if (!assetIds.has(id)) err(`${what}의 자산 "${id}" 파일이 assets/에 없어요.`);
    };
    const needObj = (id: string, what: string) => {
      if (!objIds.has(id)) err(`${what}: 물체 "${id}"가 objects에 없어요.`);
    };
    needAsset(s.background, '배경');
    for (const o of s.objects) {
      needAsset(o.img, `물체 ${o.id}`);
      if (o.alive) {
        const { preset, ...rest } = o.alive as Record<string, unknown> & { preset: string };
        for (const m of motionProblems(rest, preset)) err(`물체 ${o.id}의 움직임: ${m}`);
      }
    }
    if (p.chapters.every((c) => c.data.id !== s.chapter)) err(`챕터 "${s.chapter}"가 없어요.`);
    s.flow.forEach((cue, i) => {
      const what = `flow ${i + 1}번째 (${cue.do})`;
      if (cue.do === 'say' && lines.resolve(cue.id).length === 0)
        err(`${what}: 대사 "${cue.id}"가 대사표에 없어요.`);
      if ('obj' in cue && typeof cue.obj === 'string') needObj(cue.obj, what);
      if (cue.do === 'particles') {
        needAsset(particleAssetId(cue.kind), what);
        if (cue.at) needObj(cue.at, what);
      }
      if (cue.do === 'sfx') needAsset(cue.id, what);
      if (cue.do === 'motion') {
        const {
          do: _d,
          obj: _o,
          preset,
          ...rest
        } = cue as Record<string, unknown> & {
          preset: string;
        };
        for (const m of motionProblems(rest, preset)) err(`${what}: ${m}`);
      }
    });
  }
  for (const { file, data: c } of p.chapters) {
    if (c.prologue && !p.stories.some((s) => s.data.id === c.prologue)) {
      add({
        code: 'S1',
        level: 'error',
        where: c.id,
        file,
        message: `프롤로그 "${c.prologue}" 이야기 파일이 content/chapters/${c.id}/stories/에 없어요.`,
      });
    }
  }
}

// ───────────────────────── M. 챕터 지도 (PR5, 기획안 v0.12) ─────────────────────────

function ruleM(p: Project, add: Add): void {
  const { config } = p;
  const assetIds = new Set(p.assets.map((a) => a.id));
  const H = config.screen.design_height;
  const W = config.screen.design_width;
  const stageBottom = H * (1 - config.screen.subtitle_band);
  for (const { file, data: c } of p.chapters) {
    const e = (code: string, message: string, level: 'error' | 'warn' = 'error') =>
      add({ code, level, where: `${c.id} 지도`, file, message });
    const places = c.map.places;
    // M1 장면 번호: 겹치지 않고 1부터 차례대로, 5개가 아니면 경고
    const nos = places.map((pl) => pl.scene_no);
    if (new Set(nos).size !== nos.length) e('M1', `장소의 장면 번호가 겹쳐요: ${nos.join(', ')}`);
    else if (![...nos].sort((a, b) => a - b).every((n, i) => n === i + 1)) {
      e('M1', `장소의 장면 번호는 1부터 차례대로여야 해요: ${nos.join(', ')}`);
    }
    if (places.length !== 5)
      e(
        'M1',
        `장소가 ${places.length}개예요. 챕터마다 5개가 기본이에요 (기획안 챕터 리듬).`,
        'warn',
      );
    // M3 화면 안, 자막 자리와 안 겹침 (이름표 위 + 도장 줄 아래 포함)
    const titleH = config.map.title_font_px * 1.4;
    const stampH = config.map.stamp_px * 1.3;
    const boxes = places.map((pl) => ({
      pl,
      x0: pl.x - pl.w / 2,
      x1: pl.x + pl.w / 2,
      y0: pl.y - pl.h / 2 - titleH,
      y1: pl.y + pl.h / 2 + stampH,
    }));
    for (const b of boxes) {
      if (b.x0 < 0 || b.x1 > W || b.y0 < 0) {
        e('M3', `장소 ${b.pl.scene_no}(${b.pl.title})가 화면 밖으로 나가요.`);
      } else if (b.y1 > stageBottom) {
        e('M3', `장소 ${b.pl.scene_no}(${b.pl.title})의 도장 줄이 아래 자막 자리(1/5)와 겹쳐요.`);
      }
    }
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        if (a && b && a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1) {
          e('M3', `장소 ${a.pl.scene_no}과 ${b.pl.scene_no}가 겹쳐요.`, 'warn');
        }
      }
    }
    // M4 지도 자산과 살아난 뒤 움직임
    const need = [
      { id: c.map.background, what: '지도 그림' },
      { id: c.map.stone, what: '징검돌 그림' },
      ...places.map((pl) => ({ id: pl.img, what: `장소 ${pl.scene_no} 그림` })),
    ];
    for (const n of need) {
      if (!assetIds.has(n.id)) e('M4', `${n.what} "${n.id}" 파일이 assets/에 없어요.`);
    }
    for (const pl of places) {
      if (!pl.alive) continue;
      for (const problem of motionProblems(pl.alive, pl.alive.preset))
        e('M4', `장소 ${pl.scene_no}의 움직임: ${problem}`);
    }
  }
  // M2 장면마다 자기 챕터 지도에 장소가 있다
  for (const { file, data: s } of p.scenes) {
    const c = p.chapters.find((x) => x.data.id === s.chapter)?.data;
    if (c && !c.map.places.some((pl) => pl.scene_no === s.scene_no)) {
      add({
        code: 'M2',
        level: 'error',
        where: s.id,
        file,
        message: `장면 ${s.scene_no}번의 장소가 ${c.id} 지도에 없어요. 지도에서 갈 수 없어요.`,
        fix: `content/chapters/${c.id}/chapter.json 의 map.places 에 scene_no ${s.scene_no} 장소를 넣어 주세요.`,
      });
    }
  }
}

// ───────────────────────── 실행 ─────────────────────────

// ───────────────────────── K. 장면 점검표 "데이터로 막기" (기획안 v0.17, 설계안 5-2절 ⑨) ─────────────────────────

/** 화면에 무언가 보이는 큐가 하나라도 있나 (없으면 말로만 일어나는 반응) */
function hasVisible(cues: readonly Cue[] | undefined): boolean {
  return !!cues?.some((c) => (VISIBLE_CUES as readonly string[]).includes(c.do));
}

/** 장면 안에서 아이의 손짓·기다림으로 나오는 연출 (단서가 될 수 있는 곳) */
function clueCallers(s: Scene): Set<string> {
  const out = new Set<string>();
  for (const o of s.objects) {
    for (const a of bareAnims(o)) out.add(a);
    if (o.role === 'clue') for (const a of o.anims) out.add(a);
  }
  if (s.idle_clue) out.add(s.idle_clue.anim);
  for (const a of s.answers) if (a.kind === 'silly') out.add(a.anim);
  if (s.demos?.draw) out.add(s.demos.draw.anim);
  if (s.demos?.tilt) out.add(s.demos.tilt.anim);
  return out;
}

function ruleK(p: Project, add: Add): void {
  const { screen, bag } = p.config;
  for (const { file, data: s } of p.scenes) {
    const e = (code: string, message: string, fix?: string, level: 'error' | 'warn' = 'error') =>
      add({ code, level, where: s.id, file, message, fix });

    // K1 끝 그림 (점검표 1)
    if (!s.goal) {
      e(
        'K1',
        '끝 그림(goal)이 없어요. 무엇을 하면 끝나는지 대사와 목적지 자리가 있어야 해요 (기획안 4장 장면 점검표 1).',
        '장면 JSON에 "goal": { "line": "대사 ID", "at": { "x": 0, "y": 0 } } 를 넣고 flow에 "goal" 칸을 넣어 주세요.',
      );
    } else {
      if (!s.flow.map(parseFlowItem).some((it) => it.kind === 'goal'))
        e(
          'K1',
          'flow에 "goal"(끝 그림) 칸이 없어서 장면을 열 때 목적지를 안 보여 줘요.',
          'flow에서 문제 대사 앞에 "goal"을 넣어 주세요.',
        );
      const span = stageSpan(bag.side, bag.width_px, screen.design_width);
      const bottom = screen.design_height * (1 - screen.subtitle_band);
      const { x, y } = s.goal.at;
      if (x < span.x0 || x > span.x1 || y < 0 || y > bottom)
        e('K1', `끝 그림 목적지 (${x}, ${y})가 무대 밖이에요 (가방 띠나 아래 자막 자리).`);
      for (const o of s.objects) {
        if (o.role !== 'target') continue;
        if (Math.abs(x - o.x) <= o.w / 2 && Math.abs(y - o.y) <= o.h / 2)
          e(
            'K1',
            `끝 그림 목적지 (${x}, ${y})가 대상 "${o.name}"(${o.id}) 상자 안이에요. 그 물체 뒤에 가려져 안 보일 수 있어요.`,
            '화면에서 목적지가 보이는지 확인해 주세요 (점검표 1 "목적지가 화면에 보인다").',
            'warn',
          );
      }
    }

    // K4 정답마다 단서 (점검표 4)
    const callers = clueCallers(s);
    for (const a of s.answers) {
      if (a.kind === 'silly') continue;
      if (!a.clue) {
        e(
          'K4',
          `정답 "${a.id}"에 단서(clue)가 없어요. 맨손으로 만지거나 기다리면 그 정답의 이유가 보이고 들려야 해요 (점검표 4).`,
          '"clue": { "anims": ["맨손·기다림 반응 연출 ID"], "note": "무엇이 보이고 들리나" } 를 넣어 주세요.',
        );
        continue;
      }
      if (a.clue.anims.length === 0 && a.tool !== 'hand')
        e(
          'K4',
          `정답 "${a.id}"의 단서 연출(clue.anims)이 비었어요. 비워도 되는 건 맨손 정답뿐이에요.`,
        );
      for (const anim of a.clue.anims) {
        const cues = s.anims[anim];
        if (!cues) {
          e('K4', `정답 "${a.id}"의 단서 연출 "${anim}"이 anims에 없어요.`);
          continue;
        }
        if (!callers.has(anim))
          e(
            'K4',
            `정답 "${a.id}"의 단서 연출 "${anim}"을 부르는 곳이 없어요 (맨손 반응·가만히 단서·단서 물체·엉뚱한 답·그리기 시범 중 하나여야 해요).`,
          );
        if (!hasVisible(cues))
          e(
            'K4',
            `단서 연출 "${anim}"에 화면 변화(움직임·파티클·그림 바꾸기 등)가 없어요. 말로만 나오면 안 돼요.`,
          );
      }
    }

    // K6 엉뚱함은 화면에 (점검표 6·7)
    for (const a of s.answers) {
      if (a.kind !== 'silly') continue;
      if (!a.change)
        e(
          'K6',
          `엉뚱한 답 "${a.id}"에 화면 변화 설명(change)이 없어요 (점검표 6 "필요한 그림·움직임을 같이 적는다").`,
          '"change": "화면에 보이는 변화 한 줄" 을 넣어 주세요.',
        );
      if (s.anims[a.anim] && !hasVisible(s.anims[a.anim]))
        e(
          'K6',
          `엉뚱한 답 연출 "${a.anim}"에 화면 변화(움직임·파티클·그림 바꾸기 등)가 없어요. 말로만 나오면 안 돼요.`,
        );
    }
  }
  const fb = p.fallbacks;
  if (fb) {
    for (const [id, cues] of Object.entries(fb.data.anims)) {
      if (!hasVisible(cues))
        add({
          code: 'K6',
          level: 'error',
          where: `fallbacks.anims.${id}`,
          file: fb.file,
          message:
            '공통 반응에 화면 변화(움직임·파티클·그림 바꾸기 등)가 없어요. 말로만 나오면 안 돼요.',
        });
    }
  }
}

export function runChecks(p: Project): Issue[] {
  const issues: Issue[] = [...p.loadIssues];
  const add: Add = (i) => issues.push(i);
  const lines = new LineBook(p.lineTables.flatMap((t) => t.rows));
  ruleA(p, add);
  ruleC(p, add);
  ruleD(p, add, lines);
  ruleD7(p, add, lines);
  ruleE(p, add, lines);
  ruleF(p, add, lines);
  ruleG(p, add, lines);
  ruleK(p, add);
  ruleH(p, add, lines);
  ruleM(p, add);
  ruleS(p, add, lines);
  return issues;
}

export const _test = { answerToolIds, LineBook };
