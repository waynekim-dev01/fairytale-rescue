/**
 * 자산 파일 이름·폴더·규격 규칙 (assets-plan 2절·3절, 설계안 11절 C4·C5).
 */

import { NUMBER_PIECE } from '../../src/content/schema/tables';
import type { AssetEntry } from './types';

const NAME_RE = /^[a-z0-9]+(_[a-z0-9]+)*$/;
const COMMON_IMG_PREFIX = ['ui_', 'tool_', 'char_', 'fx_', 'stk_', 'end_', 'bg_'];
const CHAPTER_KINDS = ['bg', 'obj', 'end', 'stk', 'map'];

/** 이름·폴더·확장자 문제를 찾아 돌려준다 (빈 배열이면 통과). */
export function nameProblems(a: AssetEntry): string[] {
  const parts = a.path.split('/');
  const problems: string[] = [];
  const file = a.file;
  const top = parts[0];

  if (a.path === 'LICENSES.csv') return [];

  if (top === 'fonts') {
    if (!['subtitle.woff2', 'title.woff2', 'OFL.txt'].includes(file)) {
      problems.push('fonts/ 에는 subtitle.woff2, title.woff2, OFL.txt 만 둬요');
    }
    return problems;
  }

  const isRig = file.endsWith('.rig.json');
  const dot = file.indexOf('.');
  const base = dot >= 0 ? file.slice(0, dot) : file;
  const ext = isRig ? '.rig.json' : file.slice(file.lastIndexOf('.'));
  if (!NAME_RE.test(base)) {
    problems.push('이름은 소문자 영어·숫자와 밑줄(_)만 써요 (띄어쓰기·대문자·한글 안 됨)');
  }

  if (top === 'img') {
    const range = parts[1];
    if (parts.length !== 3 || !range) {
      problems.push('그림은 img/common/ 또는 img/chNN/ 바로 아래에 둬요');
      return problems;
    }
    if (isRig) {
      if (!/^char_[a-z0-9_]+$/.test(base))
        problems.push('rig 파일 이름은 char_이름.rig.json 이에요');
      return problems;
    }
    if (ext !== '.webp') problems.push('그림은 WebP(.webp)로 넣어요');
    if (range === 'common') {
      if (!COMMON_IMG_PREFIX.some((p) => base.startsWith(p))) {
        problems.push(`img/common/ 그림은 ${COMMON_IMG_PREFIX.join(', ')} 로 시작해요`);
      }
    } else if (/^ch\d{2}$/.test(range)) {
      const chapterKind = new RegExp(`^${range}_(s\\d_)?(${CHAPTER_KINDS.join('|')})(_|$)`);
      const chapterTool = new RegExp(`^tool_${range}_`);
      const chapterChar = /^char_/;
      if (!chapterKind.test(base) && !chapterTool.test(base) && !chapterChar.test(base)) {
        problems.push(
          `img/${range}/ 그림은 ${range}_sN_종류_설명 (종류: ${CHAPTER_KINDS.join(', ')}) 또는 tool_${range}_설명 으로 지어요`,
        );
      }
      if (/_bg(_|$)/.test(base) && !/_bg(_(far|mid|front))?$/.test(base)) {
        problems.push('배경 층은 끝에 _far, _mid, _front 중 하나만 붙여요');
      }
    } else {
      problems.push('그림 폴더는 img/common/ 또는 img/chNN/ 이에요');
    }
    return problems;
  }

  if (top === 'audio') {
    if (ext !== '.ogg') problems.push('소리는 OGG(.ogg)로 넣어요');
    const sub = parts.slice(1, -1).join('/');
    if (sub === 'sfx') {
      if (!base.startsWith('sfx_')) problems.push('효과음은 sfx_ 로 시작해요');
    } else if (sub === 'bgm') {
      if (!base.startsWith('bgm_')) problems.push('배경음악은 bgm_ 으로 시작해요');
    } else if (sub === 'vo/common') {
      // 같이 세기 숫자 조각(vo_num_1 ~)도 공용 대사표에 있어서 여기 둔다 (설계안 6-5절)
      if (!base.startsWith('vo_common_') && !NUMBER_PIECE.test(base))
        problems.push('공용 대사 음성은 vo_common_ 으로 시작해요 (숫자 조각은 vo_num_N)');
    } else if (/^vo\/ch\d{2}$/.test(sub)) {
      const ch = sub.slice(3);
      if (!base.startsWith(`vo_${ch}_`)) problems.push(`이 폴더 대사 음성은 vo_${ch}_ 로 시작해요`);
    } else {
      problems.push('소리 폴더는 audio/sfx, audio/bgm, audio/vo/common, audio/vo/chNN 이에요');
    }
    return problems;
  }

  problems.push('assets/ 바로 아래 폴더는 img, audio, fonts 뿐이에요');
  return problems;
}

/** 그림 규격 문제 (assets-plan 2절). 그림 정보가 없으면 검사하지 않는다. */
export function specProblems(a: AssetEntry): string[] {
  const img = a.image;
  if (!img) return [];
  const p: string[] = [];
  const id = a.id;
  const size = `${img.width}×${img.height}`;
  if (img.format !== 'webp') p.push(`형식이 ${img.format}이에요. WebP여야 해요`);
  if (/(^|_)bg(_(far|mid|front))?$/.test(id) || /^bg_/.test(id)) {
    if (img.width !== 2560 || img.height !== 1600)
      p.push(`배경은 2560×1600이어야 해요 (지금 ${size})`);
    if (id.endsWith('_front') && !img.hasAlpha) p.push('앞 배경 층(_front)은 투명이어야 해요');
  } else if (/_obj_/.test(id)) {
    if (Math.max(img.width, img.height) > 1200)
      p.push(`물체는 긴 변 1200px 이하여야 해요 (지금 ${size})`);
    if (!img.hasAlpha) p.push('물체는 투명 배경이어야 해요');
  } else if (/^tool_/.test(id)) {
    if (img.width !== 256 || img.height !== 256)
      p.push(`도구 아이콘은 256×256이어야 해요 (지금 ${size})`);
    if (!img.hasAlpha) p.push('도구 아이콘은 투명 배경이어야 해요');
  } else if (/^stk_/.test(id) || /_stk_/.test(id)) {
    if (img.width !== 512 || img.height !== 512) p.push(`스티커는 512×512여야 해요 (지금 ${size})`);
  } else if (/^fx_/.test(id)) {
    const long = Math.max(img.width, img.height);
    if (long < 64 || long > 128) p.push(`파티클은 64~128px이어야 해요 (지금 ${size})`);
    if (!img.hasAlpha) p.push('파티클은 투명 배경이어야 해요');
  } else if (/^char_/.test(id)) {
    if (!img.hasAlpha) p.push('캐릭터는 투명 배경이어야 해요');
  } else if (/(^|_)end_/.test(id)) {
    if (img.width !== 2560 || img.height !== 1600)
      p.push(`결말 그림 층은 2560×1600이어야 해요 (지금 ${size})`);
  }
  return p;
}
