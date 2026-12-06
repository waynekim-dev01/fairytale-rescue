import { LineBook, parseLineTable } from './lines';
import { missionImageRefs, useImageRefs } from './refs';
import {
  type Chapter,
  ChapterSchema,
  type Fallbacks,
  FallbacksSchema,
  type Scene,
  SceneSchema,
} from './schema/scene';
import { type Story, StorySchema } from './schema/story';

/**
 * 게임 안에서 쓰는 콘텐츠 묶음 (설계안 6·7절).
 * - 장면 파일은 content/chapters/<챕터>/scenes/*.json 을 빌드할 때 자동으로 찾는다 → 등록 파일 없음.
 * - 자산 목록(manifest)도 assets/ 를 훑어 자동으로 만든다. 자산 ID = 파일 이름에서 확장자를 뺀 것.
 * - 형식이 틀린 파일은 errors에 한국어로 모은다 (불러오기 화면이 보여 줌).
 */

export type AssetKind = 'image' | 'voice' | 'sfx' | 'bgm' | 'font' | 'other';

export interface AssetRef {
  id: string;
  url: string;
  kind: AssetKind;
}

export interface ContentBundle {
  chapters: Chapter[];
  /** 챕터 순서 → 장면 번호 순서 */
  scenes: Scene[];
  /** 이야기 (프롤로그, 설계안 6-7절) */
  stories: Story[];
  lines: LineBook;
  fallbacks: Fallbacks | null;
  assets: Map<string, AssetRef>;
  errors: string[];
}

export interface RawContent {
  scenes: Record<string, unknown>;
  stories?: Record<string, unknown>;
  chapters: Record<string, unknown>;
  lines: Record<string, string>;
  fallbacks: Record<string, unknown>;
  assets: Record<string, string>;
}

function kindOf(path: string): AssetKind {
  if (/\/img\//.test(path) && /\.(webp|png)$/.test(path)) return 'image';
  if (/\/audio\/vo\//.test(path)) return 'voice';
  if (/\/audio\/sfx\//.test(path)) return 'sfx';
  if (/\/audio\/bgm\//.test(path)) return 'bgm';
  if (/\.woff2$/.test(path)) return 'font';
  return 'other';
}

function shortName(path: string): string {
  return path.replace(/^\//, '');
}

/** 원재료(파일 경로 → 내용)를 검사해서 묶음으로 만든다. 시험에서도 쓴다. */
export function buildBundle(raw: RawContent): ContentBundle {
  const errors: string[] = [];

  const chapters: Chapter[] = [];
  for (const [path, data] of Object.entries(raw.chapters)) {
    const r = ChapterSchema.safeParse(data);
    if (r.success) chapters.push(r.data);
    else
      errors.push(
        `${shortName(path)}: ${r.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join(', ')}`,
      );
  }
  chapters.sort((a, b) => a.order - b.order);
  const order = new Map(chapters.map((c) => [c.id, c.order]));

  const scenes: Scene[] = [];
  for (const [path, data] of Object.entries(raw.scenes)) {
    const r = SceneSchema.safeParse(data);
    if (r.success) scenes.push(r.data);
    else
      errors.push(
        `${shortName(path)}: ${r.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join(', ')}`,
      );
  }
  scenes.sort(
    (a, b) =>
      (order.get(a.chapter) ?? 99) - (order.get(b.chapter) ?? 99) || a.scene_no - b.scene_no,
  );

  const stories: Story[] = [];
  for (const [path, data] of Object.entries(raw.stories ?? {})) {
    const r = StorySchema.safeParse(data);
    if (r.success) stories.push(r.data);
    else
      errors.push(
        `${shortName(path)}: ${r.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join(', ')}`,
      );
  }

  const rows = Object.entries(raw.lines).flatMap(
    ([path, text]) => parseLineTable(shortName(path), text).rows,
  );

  let fallbacks: Fallbacks | null = null;
  for (const [path, data] of Object.entries(raw.fallbacks)) {
    const r = FallbacksSchema.safeParse(data);
    if (r.success) fallbacks = r.data;
    else errors.push(`${shortName(path)}: 형식이 맞지 않아요`);
  }

  const assets = new Map<string, AssetRef>();
  for (const [path, url] of Object.entries(raw.assets)) {
    const file = path.split('/').pop() ?? path;
    const id = file.replace(/\.[^.]+$/, '');
    assets.set(id, { id, url, kind: kindOf(path) });
  }

  return { chapters, scenes, stories, lines: new LineBook(rows), fallbacks, assets, errors };
}

/** 빌드할 때 Vite가 파일을 찾아 넣는다 (import.meta.glob). */
export function loadBundle(): ContentBundle {
  return buildBundle({
    scenes: import.meta.glob('/content/chapters/*/scenes/*.json', {
      eager: true,
      import: 'default',
    }),
    stories: import.meta.glob('/content/chapters/*/stories/*.json', {
      eager: true,
      import: 'default',
    }),
    chapters: import.meta.glob('/content/chapters/*/chapter.json', {
      eager: true,
      import: 'default',
    }),
    lines: import.meta.glob<string>('/content/lines/*.csv', {
      eager: true,
      query: '?raw',
      import: 'default',
    }),
    fallbacks: import.meta.glob('/content/common/fallbacks.json', {
      eager: true,
      import: 'default',
    }),
    assets: import.meta.glob<string>('/assets/**/*.{webp,ogg,woff2}', {
      eager: true,
      query: '?url',
      import: 'default',
    }),
  });
}

/** 장면 하나가 쓰는 그림 ID (미리 불러오기용, 설계안 7절) */
export function sceneImageIds(scene: Scene, particleIds: readonly string[]): string[] {
  const ids = new Set<string>([scene.background]);
  for (const o of scene.objects) if ('img' in o) ids.add(o.img);
  for (const t of scene.tools) ids.add(t.icon);
  for (const m of scene.missions) for (const r of missionImageRefs(m)) ids.add(r.id);
  for (const cues of Object.values(scene.anims)) {
    for (const cue of cues) {
      if (cue.do === 'swap') ids.add(cue.img);
      // 도구 대신 다녀오는 그림 (v0.18 1-3 털뭉치 빗자루)
      if (cue.do === 'tool_visit' && cue.img) ids.add(cue.img);
    }
  }
  for (const r of useImageRefs(scene)) ids.add(r.id);
  for (const p of particleIds) ids.add(p);
  return [...ids];
}

/** 이야기 하나가 쓰는 그림 ID */
export function storyImageIds(story: Story, particleIds: readonly string[]): string[] {
  const ids = new Set<string>([story.background, 'char_boogi']);
  for (const o of story.objects) ids.add(o.img);
  for (const p of particleIds) ids.add(p);
  return [...ids];
}
