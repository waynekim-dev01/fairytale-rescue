/**
 * make-placeholders — 장면 JSON이 부르는 그림 중 파일이 없는 것만 임시 도형 그림으로 만든다 (설계안 7절).
 *
 * - 파일 이름·폴더·크기는 진짜 그림과 같은 규칙(assets-plan 2·3절)을 따른다.
 *   나중에 같은 이름의 진짜 그림으로 덮어쓰면 코드는 그대로다.
 * - 이미 있는 파일은 건드리지 않는다.
 * - 만든 파일마다 assets/LICENSES.csv 에 "자체 제작(임시 도형)" 줄을 더한다.
 * - 글자 라벨은 그림에 굽지 않는다 (게임 화면 위에 따로 띄우고 형 메뉴에서 끄고 켠다).
 *
 * 실행: npm run make-placeholders
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
import { csvRecords, parseCsv, stringifyCsv } from '../src/content/csv';
import { missionImageRefs } from '../src/content/refs';
import { REQUIRED_ASSETS } from '../src/content/required';
import type { Chapter, Scene } from '../src/content/schema/scene';
import { LICENSE_COLUMNS } from '../src/content/schema/tables';
import { PARTICLE_KINDS, particleAssetId } from '../src/motion/catalog';
import { loadProject } from './check/load';

interface Want {
  id: string;
  w: number;
  h: number;
  kind: '배경' | '지도' | '물체' | '도구' | '캐릭터' | '파티클' | 'UI';
}

const ASSETS = 'assets';

function folderFor(id: string): string {
  const m = id.match(/^(?:tool_)?(ch\d{2})_/);
  return m ? `img/${m[1]}` : 'img/common';
}

/** 이름으로 정하는 연한 색 (늘 같은 이름 → 같은 색) */
function hue(id: string): number {
  let h = 0;
  for (const ch of id) h = (h * 31 + (ch.codePointAt(0) ?? 0)) % 360;
  return h;
}
const fill = (id: string, l = 72) => `hsl(${hue(id)}, 55%, ${l}%)`;
const line = (id: string) => `hsl(${hue(id)}, 45%, 38%)`;

function svg(w: number, h: number, body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
}

function shape(want: Want): string {
  const { id, w, h } = want;
  const sw = Math.max(4, Math.round(Math.min(w, h) * 0.04));
  if (want.kind === '배경') {
    const skyH = h * 0.55;
    const band = h * 0.8; // 아래 1/5은 자막 자리라 단순하게
    return svg(
      w,
      h,
      `<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
         <stop offset="0" stop-color="hsl(${hue(id)}, 60%, 82%)"/><stop offset="1" stop-color="hsl(${hue(id)}, 50%, 92%)"/>
       </linearGradient></defs>
       <rect width="${w}" height="${h}" fill="url(#sky)"/>
       <path d="M0 ${skyH} Q ${w * 0.25} ${skyH - 80} ${w * 0.5} ${skyH} T ${w} ${skyH} V ${h} H 0 Z" fill="hsl(${(hue(id) + 120) % 360}, 35%, 70%)"/>
       <rect y="${band}" width="${w}" height="${h - band}" fill="hsl(${(hue(id) + 120) % 360}, 25%, 80%)"/>
       <rect x="${w - 280}" width="280" height="${h}" fill="hsl(${hue(id)}, 15%, 88%)" opacity="0.6"/>`,
    );
  }
  if (want.kind === '지도') {
    // 지도: 낡은 종이 위 언덕 몇 개 (장소·징검돌은 따로 그림). 아래 1/5은 자막 자리라 단순하게
    const band = h * 0.8;
    return svg(
      w,
      h,
      `<rect width="${w}" height="${h}" fill="hsl(40, 45%, 88%)"/>
       <ellipse cx="${w * 0.18}" cy="${h * 0.42}" rx="${w * 0.2}" ry="${h * 0.18}" fill="hsl(110, 30%, 80%)"/>
       <ellipse cx="${w * 0.55}" cy="${h * 0.3}" rx="${w * 0.22}" ry="${h * 0.14}" fill="hsl(120, 28%, 82%)"/>
       <ellipse cx="${w * 0.82}" cy="${h * 0.55}" rx="${w * 0.2}" ry="${h * 0.2}" fill="hsl(100, 30%, 80%)"/>
       <path d="M0 ${h * 0.7} Q ${w * 0.3} ${h * 0.6} ${w * 0.6} ${h * 0.72} T ${w} ${h * 0.68} V ${band} H 0 Z" fill="hsl(90, 25%, 78%)"/>
       <rect y="${band}" width="${w}" height="${h - band}" fill="hsl(40, 35%, 84%)"/>`,
    );
  }
  if (id === 'ui_lock') {
    return svg(
      w,
      h,
      `<path d="M${w * 0.28} ${h * 0.45} V${h * 0.3} A${w * 0.22} ${w * 0.22} 0 0 1 ${w * 0.72} ${h * 0.3} V${h * 0.45}" fill="none" stroke="#6b5a3a" stroke-width="${sw * 2}"/>
       <rect x="${w * 0.14}" y="${h * 0.44}" width="${w * 0.72}" height="${h * 0.5}" rx="${w * 0.1}" fill="#e0b84a" stroke="#6b5a3a" stroke-width="${sw}"/>
       <circle cx="${w / 2}" cy="${h * 0.66}" r="${w * 0.07}" fill="#6b5a3a"/>`,
    );
  }
  if (id === 'ui_stamp_slot') {
    return svg(
      w,
      h,
      `<circle cx="${w / 2}" cy="${h / 2}" r="${w / 2 - sw * 2}" fill="#ffffff" fill-opacity="0.75" stroke="#9a8f7e" stroke-width="${sw}" stroke-dasharray="${sw * 2} ${sw * 1.5}"/>`,
    );
  }
  if (id === 'ui_stamp' || id === 'ui_stamp_hidden') {
    const c = w / 2;
    if (id === 'ui_stamp_hidden') {
      const star = Array.from({ length: 10 }, (_, i) => {
        const r = (i % 2 === 0 ? 0.42 : 0.19) * w;
        const a = (Math.PI / 5) * i - Math.PI / 2;
        return `${c + Math.cos(a) * r},${c + Math.sin(a) * r}`;
      }).join(' ');
      return svg(
        w,
        h,
        `<polygon points="${star}" fill="#f2c230" stroke="#9a6a10" stroke-width="${sw}"/>`,
      );
    }
    return svg(
      w,
      h,
      `<circle cx="${c}" cy="${c}" r="${w / 2 - sw * 2}" fill="#e05050" stroke="#902828" stroke-width="${sw}"/>
       <circle cx="${c}" cy="${c}" r="${w * 0.22}" fill="none" stroke="#ffffff" stroke-width="${sw}"/>`,
    );
  }
  if (id === 'ui_btn_home') {
    return svg(
      w,
      h,
      `<circle cx="${w / 2}" cy="${h / 2}" r="${w / 2 - sw}" fill="#ffd97a" stroke="#b08a2a" stroke-width="${sw}"/>
       <path d="M${w * 0.27} ${h * 0.52} L${w / 2} ${h * 0.28} L${w * 0.73} ${h * 0.52} V${h * 0.74} H${w * 0.27} Z" fill="#ffffff" stroke="#6b5a3a" stroke-width="${sw}"/>`,
    );
  }
  if (/_map_obj_stone$/.test(id)) {
    return svg(
      w,
      h,
      `<ellipse cx="${w / 2}" cy="${h / 2}" rx="${w / 2 - sw}" ry="${h / 2 - sw}" fill="hsl(30, 15%, 72%)" stroke="hsl(30, 15%, 45%)" stroke-width="${sw}"/>`,
    );
  }
  if (want.kind === '도구') {
    const r = w / 2 - sw * 2;
    return svg(
      w,
      h,
      `<circle cx="${w / 2}" cy="${h / 2}" r="${r}" fill="${fill(id)}" stroke="${line(id)}" stroke-width="${sw}"/>
       <circle cx="${w / 2}" cy="${h / 2}" r="${r * 0.55}" fill="none" stroke="#fff" stroke-width="${sw}" opacity="0.7"/>`,
    );
  }
  if (want.kind === '파티클') {
    const c = w / 2;
    const kind = id.replace(/^fx_/, '').replace(/_\d+$/, '');
    const shapes: Record<string, string> = {
      sparkle: `<path d="M${c} 4 L${c + 12} ${c - 12} L${w - 4} ${c} L${c + 12} ${c + 12} L${c} ${h - 4} L${c - 12} ${c + 12} L4 ${c} L${c - 12} ${c - 12} Z" fill="#ffe680"/>`,
      petal: `<ellipse cx="${c}" cy="${c}" rx="${c * 0.45}" ry="${c * 0.85}" fill="#ffb3c8" transform="rotate(30 ${c} ${c})"/>`,
      droplet: `<path d="M${c} 6 C ${c + 30} ${c} ${c + 30} ${h - 10} ${c} ${h - 8} C ${c - 30} ${h - 10} ${c - 30} ${c} ${c} 6 Z" fill="#8cc8ff"/>`,
      smoke: `<circle cx="${c}" cy="${c}" r="${c * 0.8}" fill="#c8c8c8" opacity="0.85"/>`,
      feather: `<ellipse cx="${c}" cy="${c}" rx="${c * 0.25}" ry="${c * 0.9}" fill="#f4f0e6" stroke="#b8b0a0" stroke-width="3" transform="rotate(-25 ${c} ${c})"/>`,
      note: `<circle cx="${c - 12}" cy="${h - 26}" r="18" fill="#6a5acd"/><rect x="${c + 2}" y="12" width="8" height="${h - 40}" fill="#6a5acd"/>`,
    };
    return svg(w, h, shapes[kind] ?? `<circle cx="${c}" cy="${c}" r="${c * 0.8}" fill="#fff"/>`);
  }
  if (id === 'char_boogi') {
    const c = w / 2;
    return svg(
      w,
      h,
      `<circle cx="${c}" cy="${c}" r="${c - sw}" fill="#efe6d2" stroke="#8a7a5a" stroke-width="${sw}"/>
       <circle cx="${c - w * 0.17}" cy="${h * 0.42}" r="${w * 0.12}" fill="#fff" stroke="#8a7a5a" stroke-width="3"/>
       <circle cx="${c + w * 0.17}" cy="${h * 0.42}" r="${w * 0.12}" fill="#fff" stroke="#8a7a5a" stroke-width="3"/>
       <path d="M${c - 12} ${h * 0.58} L${c + 12} ${h * 0.58} L${c} ${h * 0.7} Z" fill="#e8a040"/>`,
    );
  }
  if (id === 'ui_pot') {
    return svg(
      w,
      h,
      `<path d="M${w * 0.1} ${h * 0.35} H${w * 0.9} L${w * 0.82} ${h * 0.92} Q${w / 2} ${h} ${w * 0.18} ${h * 0.92} Z" fill="#9a8a78" stroke="#5a4a3a" stroke-width="${sw}"/>
       <rect x="${w * 0.04}" y="${h * 0.26}" width="${w * 0.92}" height="${h * 0.12}" rx="${h * 0.06}" fill="#b8a690" stroke="#5a4a3a" stroke-width="${sw}"/>`,
    );
  }
  if (id === 'char_hero') {
    return svg(
      w,
      h,
      `<rect x="${w * 0.15}" y="${h * 0.38}" width="${w * 0.7}" height="${h * 0.58}" rx="${w * 0.3}" fill="#8fb8e8" stroke="#3d6a9a" stroke-width="${sw}"/>
       <circle cx="${w / 2}" cy="${h * 0.22}" r="${w * 0.22}" fill="#f6d8b8" stroke="#a07850" stroke-width="${sw}"/>`,
    );
  }
  // 물체: 둥근 네모. 바뀐 뒤 모습(_after)은 타원으로 달라 보이게
  if (/_after$/.test(id)) {
    return svg(
      w,
      h,
      `<ellipse cx="${w / 2}" cy="${h * 0.6}" rx="${w / 2 - sw}" ry="${h * 0.38}" fill="${fill(id, 82)}" stroke="${line(id)}" stroke-width="${sw}" stroke-dasharray="${sw * 3} ${sw * 2}"/>`,
    );
  }
  const r = Math.min(w, h) * 0.22;
  return svg(
    w,
    h,
    `<rect x="${sw}" y="${sw}" width="${w - sw * 2}" height="${h - sw * 2}" rx="${r}" fill="${fill(id)}" stroke="${line(id)}" stroke-width="${sw}"/>`,
  );
}

function wantsFrom(scenes: Scene[], chapters: Chapter[]): Map<string, Want> {
  const wants = new Map<string, Want>();
  const put = (w: Want) => {
    if (!wants.has(w.id)) wants.set(w.id, w);
  };
  for (const s of scenes) {
    put({ id: s.background, w: 2560, h: 1600, kind: '배경' });
    const boxes = new Map<string, { w: number; h: number }>();
    for (const o of s.objects) {
      if ('img' in o) {
        boxes.set(o.id, { w: o.w, h: o.h });
        put({ id: o.img, w: Math.round(o.w), h: Math.round(o.h), kind: '물체' });
      }
    }
    for (const t of s.tools) put({ id: t.icon, w: 256, h: 256, kind: '도구' });
    for (const m of s.missions)
      for (const r of missionImageRefs(m)) put({ id: r.id, w: 160, h: 160, kind: '물체' });
    for (const cues of Object.values(s.anims)) {
      for (const cue of cues) {
        if (cue.do === 'swap' && cue.obj !== '$target') {
          const box = boxes.get(cue.obj) ?? { w: 400, h: 400 };
          put({ id: cue.img, w: Math.round(box.w), h: Math.round(box.h), kind: '물체' });
        }
      }
    }
  }
  // 챕터 지도 (PR5): 지도 그림, 장소, 징검돌
  for (const c of chapters) {
    put({ id: c.map.background, w: 2560, h: 1600, kind: '지도' });
    for (const pl of c.map.places)
      put({ id: pl.img, w: Math.round(pl.w), h: Math.round(pl.h), kind: '물체' });
    put({ id: c.map.stone, w: 96, h: 60, kind: '물체' });
  }
  for (const kind of PARTICLE_KINDS)
    put({ id: particleAssetId(kind), w: 96, h: 96, kind: '파티클' });
  const charSize: Record<string, [number, number]> = {
    char_hero: [220, 360],
    char_boogi: [180, 180],
    ui_pot: [230, 210],
    ui_lock: [120, 140],
    ui_stamp_slot: [128, 128],
    ui_stamp: [128, 128],
    ui_stamp_hidden: [128, 128],
    ui_btn_home: [150, 150],
  };
  for (const id of REQUIRED_ASSETS) {
    const [w, h] = charSize[id] ?? [200, 200];
    put({ id, w, h, kind: id.startsWith('ui_') ? 'UI' : '캐릭터' });
  }
  return wants;
}

async function main(): Promise<void> {
  const project = await loadProject('.');
  if (project.loadIssues.length > 0) {
    console.error(
      '✖ 장면 JSON 형식 오류가 있어 임시 그림을 만들 수 없어요. 먼저 npm run check-content 로 고쳐 주세요.',
    );
    process.exit(1);
  }
  const have = new Set(project.assets.map((a) => a.id));
  const wants = wantsFrom(
    project.scenes.map((s) => s.data),
    project.chapters.map((c) => c.data),
  );
  const made: Want[] = [];
  for (const want of wants.values()) {
    if (have.has(want.id)) continue;
    const path = join(ASSETS, folderFor(want.id), `${want.id}.webp`);
    mkdirSync(dirname(path), { recursive: true });
    const image = sharp(Buffer.from(shape(want)));
    await (want.kind === '배경' || want.kind === '지도'
      ? image.flatten({ background: '#ffffff' })
      : image.ensureAlpha()
    )
      .webp({ lossless: true })
      .toFile(path);
    made.push(want);
  }

  // 장부에 줄 더하기
  const licPath = join(ASSETS, 'LICENSES.csv');
  const rows: string[][] = existsSync(licPath)
    ? parseCsv(readFileSync(licPath, 'utf8'))
    : [[...LICENSE_COLUMNS]];
  const listed = new Set(csvRecords(rows).records.map((r) => r.values.파일));
  const today = new Date().toISOString().slice(0, 10);
  for (const m of made) {
    const file = `${m.id}.webp`;
    if (listed.has(file)) continue;
    rows.push([
      file,
      m.kind,
      '자체 제작(임시 도형)',
      'Claude Code',
      '자체',
      'O',
      'O',
      'X',
      today,
      '임시 — 진짜 그림으로 교체 예정',
    ]);
  }
  writeFileSync(licPath, stringifyCsv(rows));
  console.log(
    `✓ 임시 그림 ${made.length}개를 만들었어요 (이미 있던 ${wants.size - made.length}개는 그대로).`,
  );
  for (const m of made) console.log(`   ${folderFor(m.id)}/${m.id}.webp  ${m.w}×${m.h}  ${m.kind}`);
}

main().catch((e: unknown) => {
  console.error(`✖ ${(e as Error).message}`);
  process.exit(1);
});
