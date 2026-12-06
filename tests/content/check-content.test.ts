/**
 * check-content 규칙 시험 (설계안 12절 "콘텐츠 시험").
 * 저장소의 진짜 데이터(오류 0개)를 바탕으로, 규칙마다 일부러 하나씩 망가뜨려서
 * 그 규칙 번호가 정확히 잡히는지 확인한다.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { loadProject, schemaIssues } from '../../scripts/check/load';
import { chainProblem, runChecks } from '../../scripts/check/rules';
import type { Issue, Project } from '../../scripts/check/types';
import { isNumberMission, type Scene, SceneSchema } from '../../src/content/schema/scene';
import { subtitleLength } from '../../src/content/schema/tables';
import { firstReadyFallback, INTERACTIONS } from '../../src/interactions/catalog';

let base: Project;

beforeAll(async () => {
  base = await loadProject('.');
});

function run(mutate: (p: Project) => void): Issue[] {
  const p = structuredClone(base);
  mutate(p);
  return runChecks(p);
}
const codes = (issues: Issue[], level?: Issue['level']) =>
  issues.filter((i) => !level || i.level === level).map((i) => i.code);
const thorns = (p: Project) => {
  const s = p.scenes.find((x) => x.data.id === 'ch01_s2_thorns');
  if (!s) throw new Error('가시덤불 장면이 없어요');
  return s.data;
};
const gate = (p: Project) => {
  const s = p.scenes.find((x) => x.data.id === 'ch01_s1_gate');
  if (!s) throw new Error('성문 장면이 없어요');
  return s.data;
};
const wheel = (p: Project) => {
  const s = p.scenes.find((x) => x.data.id === 'ch01_s3_wheel');
  if (!s) throw new Error('물레 방 장면이 없어요');
  return s.data;
};
/** 장면의 첫 미션이 숫자 미션이면 그것 */
const numMission = (s: Scene) => {
  const m = s.missions[0];
  return m && isNumberMission(m) ? m : undefined;
};
const dragon = (p: Project) => {
  const s = p.scenes.find((x) => x.data.id === 'ch01_s4_dragon');
  if (!s) throw new Error('용 장면이 없어요');
  return s.data;
};
const row = (p: Project, id: string) => {
  const r = p.lineTables.flatMap((t) => t.rows).find((x) => x.id === id);
  if (!r) throw new Error(`대사 ${id}가 없어요`);
  return r;
};

describe('진짜 데이터', () => {
  it('오류가 0개다', () => {
    const errors = runChecks(base).filter((i) => i.level === 'error');
    expect(errors).toEqual([]);
  });
});

describe('A. 기획안 10장 규칙', () => {
  it('A1 정답이 3개보다 적으면', () => {
    const issues = run((p) => {
      const s = thorns(p);
      s.answers = s.answers.filter((a) => a.id !== 'ans_cut');
    });
    expect(codes(issues, 'error')).toContain('A1');
  });
  it('A1 숨은 정답이 없으면', () => {
    const issues = run((p) => {
      const s = thorns(p);
      s.answers = s.answers.filter((a) => a.kind !== 'hidden');
    });
    expect(codes(issues, 'error')).toContain('A1');
  });
  it('A2 한 장면 안에 같은 유형', () => {
    const issues = run((p) => {
      const a = thorns(p).answers.find((x) => x.id === 'ans_cut');
      if (a && a.kind !== 'silly') a.type = '그리기';
    });
    expect(codes(issues, 'error')).toContain('A2');
  });
  it('A2 이웃 장면에 같은 유형 (두 장면 숨은 정답이 모두 "마음")', () => {
    const issues = run((p) => {
      dragon(p).scene_no = 3;
    });
    expect(codes(issues, 'error')).toContain('A2');
  });
  it('A3 method_key가 겹치면', () => {
    const issues = run((p) => {
      const a = dragon(p).answers.find((x) => x.id === 'ans_snow');
      if (a && a.kind !== 'silly') a.method_key = 'mole_tunnel';
    });
    expect(codes(issues, 'error')).toContain('A3');
  });
  it('A3 shared_reason이 있으면 겹쳐도 된다', () => {
    const issues = run((p) => {
      const a = dragon(p).answers.find((x) => x.id === 'ans_snow');
      if (a && a.kind !== 'silly') {
        a.method_key = 'mole_tunnel';
        a.shared_reason = '원작 재현';
      }
    });
    expect(codes(issues, 'error')).not.toContain('A3');
  });
  it('A4 추가 요소가 3개면', () => {
    const issues = run((p) => {
      const solve = dragon(p).steps.solve;
      if (solve) solve.board_puzzle = '할리갈리';
    });
    expect(codes(issues, 'error')).toContain('A4');
  });
  it('A5 같은 조작이 이어지는 장면에 연달아', () => {
    const issues = run((p) => {
      const s = dragon(p);
      s.scene_no = 3;
      s.steps.solve?.interactions.push({ type: 'draw_connect', variant: 'ladder' });
    });
    expect(codes(issues, 'error')).toContain('A5');
  });
  it('A5 같은 조작을 두 번 쓰는데 변형이 같으면', () => {
    const issues = run((p) => {
      dragon(p).steps.solve?.interactions.push({ type: 'draw_connect', variant: 'bridge' });
    });
    expect(codes(issues, 'error')).toContain('A5');
  });
  it('A5 두 번째가 다른 변형이면 통과', () => {
    const issues = run((p) => {
      dragon(p).steps.solve?.interactions.push({ type: 'draw_connect', variant: 'ladder' });
    });
    expect(codes(issues, 'error')).not.toContain('A5');
  });
  it('A6 시간 예산이 210초를 넘으면', () => {
    const issues = run((p) => {
      thorns(p).time_budget_sec = 300;
    });
    expect(codes(issues, 'error')).toContain('A6');
  });
  it('A7 장비가 필요한 조작에 대체 사슬이 없으면', () => {
    INTERACTIONS.test_mic = {
      title: '시험',
      ready: true,
      needs: 'mic',
      variants: ['basic'],
      params: INTERACTIONS.tap_mash?.params ?? (undefined as never),
    };
    try {
      expect(chainProblem('test_mic')).toMatch(/대체 사슬이 없어요/);
      expect(
        codes(
          run(() => {}),
          'error',
        ),
      ).toContain('A7');
    } finally {
      delete INTERACTIONS.test_mic;
    }
  });
  it('A7 대체 사슬 맨 끝도 장비가 필요하면 (불기 → 표정에서 멈춤)', () => {
    const blow = INTERACTIONS.blow;
    if (!blow) throw new Error('blow가 없어요');
    const before = blow.fallback;
    blow.fallback = ['face_expression'];
    try {
      expect(chainProblem('blow')).toMatch(/맨 끝/);
      expect(
        codes(
          run(() => {}),
          'error',
        ),
      ).toContain('A7');
    } finally {
      blow.fallback = before;
    }
  });
  it('A7 지금 설명표의 사슬은 모두 장비 없는 조작으로 끝난다 (불기 → 표정 → 문지르기)', () => {
    expect(INTERACTIONS.blow?.fallback).toEqual(['face_expression', 'rub']);
    for (const type of Object.keys(INTERACTIONS)) expect(chainProblem(type)).toBeUndefined();
    // 표정은 아직 엔진에 없으니 게임은 문지르기로 넘어가야 한다 (rub도 아직 없어 지금은 없음)
    expect(firstReadyFallback('blow')).toBeUndefined();
  });
});

describe('C. 자산과 장부', () => {
  it('C1 장부에 없는 파일', () => {
    const issues = run((p) => {
      if (p.licenses)
        p.licenses.rows = p.licenses.rows.filter((r) => r.values.파일 !== 'tool_carrot.webp');
    });
    expect(codes(issues, 'error')).toContain('C1');
  });
  it('C2 장부에만 있고 파일이 없으면 경고', () => {
    const issues = run((p) => {
      p.licenses?.rows.push({ line: 999, cellCount: 10, values: { 파일: 'ghost.webp' } });
    });
    expect(codes(issues, 'warn')).toContain('C2');
  });
  it('C3 장부 필수 칸이 비면', () => {
    const issues = run((p) => {
      const r = p.licenses?.rows[0];
      if (r) r.values.라이선스 = '';
    });
    expect(codes(issues, 'error')).toContain('C3');
  });
  it('C4 파일 이름 규칙', () => {
    const issues = run((p) => {
      p.assets.push({
        path: 'img/common/Big Carrot.webp',
        file: 'Big Carrot.webp',
        id: 'Big Carrot',
        bytes: 1,
      });
    });
    expect(codes(issues, 'error')).toContain('C4');
  });
  it('C4 공용 음성 폴더: vo_common_ 과 숫자 조각 vo_num_N은 되고, 다른 이름은 안 됨', async () => {
    const { nameProblems } = await import('../../scripts/check/asset-rules');
    const at = (file: string) =>
      nameProblems({ path: `audio/vo/common/${file}`, file, id: file.slice(0, -4), bytes: 1 });
    expect(at('vo_common_hint_3.ogg')).toEqual([]);
    expect(at('vo_num_7.ogg')).toEqual([]);
    expect(at('vo_ch01_s2_intro.ogg').length).toBeGreaterThan(0);
    expect(at('num_7.ogg').length).toBeGreaterThan(0);
  });
  it('C5 도구 아이콘 크기', () => {
    const issues = run((p) => {
      const a = p.assets.find((x) => x.id === 'tool_carrot');
      if (a?.image) a.image.width = 300;
    });
    expect(codes(issues, 'error')).toContain('C5');
  });
  it('C6 자산 ID가 겹치면', () => {
    const issues = run((p) => {
      p.assets.push({
        path: 'img/ch01/tool_carrot.webp',
        file: 'tool_carrot.webp',
        id: 'tool_carrot',
        bytes: 1,
      });
    });
    expect(codes(issues, 'error')).toContain('C6');
  });
});

describe('D. 연결·형식', () => {
  it('D1 없는 그림', () => {
    const issues = run((p) => {
      thorns(p).background = 'ch01_s2_bg_missing';
    });
    expect(codes(issues, 'error')).toContain('D1');
  });
  it('D2 없는 대사', () => {
    const issues = run((p) => {
      const h = thorns(p).hints;
      if (h) h[1].line = 'vo_ch01_s2_hint_9';
    });
    expect(codes(issues, 'error')).toContain('D2');
  });
  it('D3 없는 대상', () => {
    const issues = run((p) => {
      const a = thorns(p).answers.find((x) => x.id === 'ans_mole');
      if (a) a.target = 'no_such_target';
    });
    expect(codes(issues, 'error')).toContain('D3');
  });
  it('D3 흐름의 anim:·outro_next·?first가 가리키는 것이 있어야 (PR-A2)', () => {
    const anim = run((p) => {
      thorns(p).flow.push('anim:no_such_anim?first');
    });
    expect(codes(anim, 'error')).toContain('D3');
    const outro = run((p) => {
      const s = thorns(p);
      s.flow.push('outro_next');
      delete s.outro_next;
    });
    expect(codes(outro, 'error')).toContain('D3');
    const place = run((p) => {
      thorns(p).outro_next = { '7': 'vo_ch01_s2_outro' };
    });
    expect(codes(place, 'error')).toContain('D3');
  });
  it('D3 콕 누르기 대상·단서 연출이 있어야 (PR-A2)', () => {
    const tap = run((p) => {
      const st = dragon(p).steps.invite;
      const use = st?.interactions[0];
      if (use) use.target = 'no_such_obj';
    });
    expect(codes(tap, 'error')).toContain('D3');
    const clue = run((p) => {
      const o = thorns(p).objects.find((x) => x.role === 'clue');
      if (o?.role === 'clue') o.anims = ['no_such_anim'];
    });
    expect(codes(clue, 'error')).toContain('D3');
  });
  it('D4 쓸 수 없는 상황 값', () => {
    const issues = run((p) => {
      row(p, 'vo_ch01_s2_intro').situation = '아무거나';
    });
    expect(codes(issues, 'error')).toContain('D4');
  });
  it('D4 대사표 칸 수가 틀리면', () => {
    const issues = run((p) => {
      p.lineTables[0]?.badRows.push({ line: 3, cellCount: 9 });
    });
    expect(codes(issues, 'error')).toContain('D4');
  });
  it('D4 상황 괄호 꼬리는 괜찮고, 괄호 앞이 목록 밖이면 오류', () => {
    const ok = run((p) => {
      row(p, 'vo_ch01_s2_intro').situation = '시작(다시 할 때)';
    });
    expect(codes(ok, 'error')).not.toContain('D4');
    const bad = run((p) => {
      row(p, 'vo_ch01_s2_intro').situation = '아무거나(다음: 1-3)';
    });
    expect(codes(bad, 'error')).toContain('D4');
  });
  it('D4 화자가 config에 없으면', () => {
    const issues = run((p) => {
      row(p, 'vo_ch01_s2_intro').speaker = '용';
    });
    expect(codes(issues, 'error')).toContain('D4');
  });
  it('D4 녹음 순위 값이 틀리거나, 이름 대사를 녹음하려 하면', () => {
    const bad = run((p) => {
      row(p, 'vo_ch01_s2_intro').priority = '높음';
    });
    expect(codes(bad, 'error')).toContain('D4');
    const named = run((p) => {
      row(p, 'vo_ch01_s2_praise_name').priority = '1';
    });
    expect(codes(named, 'error')).toContain('D4');
  });
  it('D4 장면 칸: 번호로 시작하면 이름은 자유, 다른 번호면 오류', () => {
    const ok = run((p) => {
      row(p, 'vo_ch01_s2_intro').scene = '1-2';
    });
    expect(codes(ok, 'error')).not.toContain('D4');
    const bad = run((p) => {
      row(p, 'vo_ch01_s2_intro').scene = '1-3 물레 방';
    });
    expect(codes(bad, 'error')).toContain('D4');
    const num = run((p) => {
      row(p, 'vo_num_3').scene = '공용';
    });
    expect(codes(num, 'error')).toContain('D4');
  });
  it('D7 아무 데서도 안 부르는 대사는 경고, 장면 파일이 없는 장면의 대사는 참고', () => {
    const issues = run((p) => {
      thorns(p).lines.praise = 'vo_ch01_s2_outro';
      // 장면 파일이 아직 없는 장면 흉내: 1-1 장면 파일을 뺌 (v0.18에 다섯 장면이 다 생김)
      p.scenes = p.scenes.filter((x) => x.data.id !== 'ch01_s1_gate');
    });
    const d7 = issues.filter((i) => i.code === 'D7');
    expect(d7.some((i) => i.level === 'warn' && i.message.includes('vo_ch01_s2_praise'))).toBe(
      true,
    );
    expect(d7.some((i) => i.level === 'info' && i.where.startsWith('1-1'))).toBe(true);
    expect(d7.every((i) => i.level !== 'error')).toBe(true);
  });
  it('D5 없는 조작 방식', () => {
    const issues = run((p) => {
      thorns(p).steps.solve?.interactions.push({ type: 'teleport' });
    });
    expect(codes(issues, 'error')).toContain('D5');
  });
  it('D5 아직 엔진에 없는 조작', () => {
    const issues = run((p) => {
      thorns(p).steps.solve?.interactions.push({ type: 'tilt' });
    });
    expect(codes(issues, 'error')).toContain('D5');
  });
  it('D6 조작 칸에 판정 숫자를 넣으면', () => {
    const issues = run((p) => {
      thorns(p).steps.solve?.interactions.push({ type: 'tap_mash', anchor_radius_px: 200 });
    });
    expect(codes(issues, 'error')).toContain('D6');
  });
  it('D6 물체에 판정 숫자 칸을 넣으면 (형식 검사에서)', () => {
    const raw = structuredClone(thorns(base)) as unknown as { objects: Record<string, unknown>[] };
    const first = raw.objects[0];
    if (first) first.hit_scale = 1.5;
    const r = SceneSchema.safeParse(raw);
    expect(r.success).toBe(false);
    if (!r.success)
      expect(schemaIssues(r.error, raw, 'x.json', 'x').map((i) => i.code)).toContain('D6');
  });
});

describe('E. 대사·자막 원칙', () => {
  it('E1 힌트 대사에 정답 도구 이름', () => {
    const issues = run((p) => {
      row(p, 'vo_ch01_s2_hint_2').text = '부엉? 당근이 반짝반짝하네?';
    });
    expect(codes(issues, 'error')).toContain('E1');
  });
  it('E1 공용 힌트 3단계 대사에도', () => {
    const issues = run((p) => {
      row(p, 'vo_common_hint_3').subtitle = '사탕이 반짝!';
    });
    // "사탕"은 정답 도구 "얼음사탕"의 일부일 뿐이라 이름 전체가 아니면 안 잡는다 → 전체 이름으로 시험
    expect(codes(issues, 'error')).not.toContain('E1');
    const again = run((p) => {
      row(p, 'vo_common_hint_3').subtitle = '얼음사탕 반짝!';
    });
    expect(codes(again, 'error')).toContain('E1');
  });
  it('E2 자막이 너무 길면', () => {
    const issues = run((p) => {
      row(p, 'vo_ch01_s2_intro').subtitle = '가시덤불이 길을 아주 꽉 막아 버렸어!';
    });
    expect(codes(issues, 'error')).toContain('E2');
  });
  it('E2 자막 셈법: 띄어쓰기 빼고, 영어 알파벳·숫자·영어 문장부호는 0.5자 (형 결정 2026-12-04)', () => {
    expect(subtitleLength('Wake up, castle!')).toBe(7);
    expect(subtitleLength('노란 실! Yellow!')).toBe(7);
    expect(subtitleLength('Shuffle, shuffle, smile!')).toBe(11);
    // 한글·한글 쪽 문장부호는 그대로 1자
    expect(subtitleLength('길이 꽉 막혔어!')).toBe(6.5);
    expect(subtitleLength('휘잉~')).toBe(3);
    expect(subtitleLength('{이름}아, 해냈어!')).toBe(8); // 이름 자리 3 + 아 + , + 해냈어 + !
  });
  it('E2 영어 자막: 7자는 통과, 11자는 경고, 13자는 오류', () => {
    const at = (subtitle: string) =>
      run((p) => {
        row(p, 'vo_ch01_s2_intro').subtitle = subtitle;
      }).filter((i) => i.code === 'E2' && i.where === 'vo_ch01_s2_intro');
    expect(at('Wake up, castle!')).toEqual([]);
    expect(at('Shuffle, shuffle, smile!').map((i) => i.level)).toEqual(['warn']);
    expect(at('Shuffle, shuffle, smile, wiggle!').map((i) => i.level)).toEqual(['error']);
  });
  it('E2 장면 파일이 아직 없는 장면의 대사는 긴 자막도 경고까지만', () => {
    const issues = run((p) => {
      row(p, 'vo_ch01_s3_intro').subtitle = '물레가 혼자서 빙글빙글 돌아요!';
      // 장면 파일이 아직 없는 장면 흉내 (v0.18에 다섯 장면이 다 생김)
      p.scenes = p.scenes.filter((x) => x.data.id !== 'ch01_s3_wheel');
    });
    const e2 = issues.filter((i) => i.code === 'E2' && i.where === 'vo_ch01_s3_intro');
    expect(e2.map((i) => i.level)).toEqual(['warn']);
  });
  it('E3 대사가 길면 경고', () => {
    const issues = run((p) => {
      row(p, 'vo_ch01_s2_intro').text = '우와, 가시덤불이 성으로 가는 길을 아주 꽉 막아 버렸어!';
    });
    expect(codes(issues, 'warn')).toContain('E3');
  });
  it('E4 금지 낱말', () => {
    const issues = run((p) => {
      row(p, 'vo_ch01_s2_silly_bounce').text = '틀렸어!';
    });
    expect(codes(issues, 'error')).toContain('E4');
  });
  it('E5 이름 대사에 대체 대사가 없으면', () => {
    const issues = run((p) => {
      row(p, 'vo_ch01_s2_praise').id = 'vo_ch01_s2_cheer';
    });
    expect(codes(issues, 'error')).toContain('E5');
  });
  it('E5 이름 자리가 이름 상황이 아닌 대사에 있으면', () => {
    const issues = run((p) => {
      row(p, 'vo_ch01_s2_outro').text = '{이름}아, 물레 방으로 가자!';
    });
    expect(codes(issues, 'error')).toContain('E5');
  });
  it('E5 이름 대사 음성 파일이 저장소에 있으면', () => {
    const issues = run((p) => {
      p.assets.push({
        path: 'audio/vo/ch01/vo_ch01_s2_praise_name.ogg',
        file: 'vo_ch01_s2_praise_name.ogg',
        id: 'vo_ch01_s2_praise_name',
        bytes: 1,
      });
    });
    expect(codes(issues, 'error')).toContain('E5');
  });
  it('E6 문제 대사가 물음표로 안 끝나면 경고', () => {
    const issues = run((p) => {
      row(p, 'vo_ch01_s2_problem').text = '성까지 가야 해.';
    });
    expect(codes(issues, 'warn')).toContain('E6');
  });
});

describe('D. 연결 (v0.18 1-1)', () => {
  it('D3 연출 move의 옮길 곳·같이 옮겨지는 것이 없는 물체면', () => {
    const issues = run((p) => {
      const cues = gate(p).anims.a_borrow_keys;
      const mv = cues?.find((c) => c.do === 'move' && c.with);
      if (mv && mv.do === 'move') {
        mv.to = 'no_such_door';
        mv.with = 'no_such_keys';
      }
    });
    const d3 = issues.filter((i) => i.code === 'D3').map((i) => i.message);
    expect(d3.some((m) => m.includes('no_such_door'))).toBe(true);
    expect(d3.some((m) => m.includes('no_such_keys'))).toBe(true);
  });
  it('D3 숨김 자리의 줍기 연출(pickup_anim)이 anims에 없으면', () => {
    const issues = run((p) => {
      const flag = gate(p).objects.find((o) => o.id === 'flag');
      if (flag?.role === 'hide_spot') flag.pickup_anim = 'k_nothing';
    });
    expect(
      issues.some((i) => i.code === 'D3' && i.level === 'error' && i.message.includes('k_nothing')),
    ).toBe(true);
  });
  it('가만히 단서 idle_clue는 { anim, wait } — 1-1 short, 1-4 long', async () => {
    const p = await loadProject('.');
    const s1 = p.scenes.find((x) => x.data.id === 'ch01_s1_gate')?.data;
    const s4 = p.scenes.find((x) => x.data.id === 'ch01_s4_dragon')?.data;
    expect(s1?.idle_clue).toEqual({ anim: 'c_cat_peek', wait: 'short' });
    expect(s4?.idle_clue?.wait).toBe('long');
    expect(p.config.clue.idle_sec).toEqual({ short: 12, long: 25 });
  });
});

describe('1-3 물레 방 검사 (v0.18)', () => {
  it('굴리기 답(roll:)을 낼 tilt_roll 단계가 없으면 D3', () => {
    const issues = run((p) => {
      const st = wheel(p).steps.solve;
      if (st) st.interactions = st.interactions.filter((u) => u.type !== 'tilt_roll');
    });
    expect(
      issues.some((i) => i.code === 'D3' && i.level === 'error' && i.message.includes('roll:web')),
    ).toBe(true);
  });
  it('기울이기 시범이 굴리는 실뭉치를 움직이면 F11', () => {
    const issues = run((p) => {
      wheel(p).anims.d_tilt?.push({ do: 'motion', obj: 'yarnball', preset: 'pop' });
    });
    expect(codes(issues, 'error')).toContain('F11');
  });
  it('stop으로 restless가 아닌 물체를 멈추려 하면 D3', () => {
    const issues = run((p) => {
      wheel(p).anims.a_lullaby?.push({ do: 'stop', obj: 'wheel' });
    });
    expect(issues.some((i) => i.code === 'D3' && i.message.includes('restless'))).toBe(true);
  });
  it('flow의 demo:tilt인데 demos.tilt가 없으면 D3', () => {
    const issues = run((p) => {
      delete wheel(p).demos;
    });
    expect(issues.some((i) => i.code === 'D3' && i.message.includes('demos.tilt'))).toBe(true);
  });
  it('몸 동작 두 개(기울이기 + 그리기)면 F8', () => {
    const issues = run((p) => {
      wheel(p).steps.solve?.interactions.push({ type: 'draw_connect' });
    });
    expect(codes(issues, 'error')).toContain('F8');
  });
});

describe('F. 장면 구성', () => {
  it('F1 엉뚱한 답이 4개보다 적으면', () => {
    const issues = run((p) => {
      const s = thorns(p);
      s.answers = s.answers.filter(
        (a) => a.id !== 'sil_bandage_mole' && a.id !== 'sil_glove_thorns',
      );
    });
    expect(codes(issues, 'error')).toContain('F1');
  });
  it('F2 장난 포인트가 3개보다 적으면', () => {
    const issues = run((p) => {
      const s = thorns(p);
      s.objects = s.objects.filter((o) => o.id !== 'humming_bee');
    });
    expect(codes(issues, 'error')).toContain('F2');
  });
  it('F2 장난 포인트를 겸하는 물체(prank_point)도 센다 — 1-1은 깃발·고양이·문지기 (v0.18)', () => {
    expect(
      codes(
        run(() => {}),
        'error',
      ),
    ).not.toContain('F2');
    const issues = run((p) => {
      for (const o of gate(p).objects) if ('prank_point' in o) delete o.prank_point;
    });
    expect(codes(issues, 'error')).toContain('F2');
  });
  it('F6 고르기 미션에 같은 모양이 둘이면 (v0.18)', () => {
    const issues = run((p) => {
      const m = gate(p).missions[0];
      if (m && !isNumberMission(m) && m.choices[1]) m.choices[1].shape = 'star';
    });
    expect(codes(issues, 'error')).toContain('F6');
  });
  it('F3 정답에 안 쓰는 도구가 너무 많으면 경고', () => {
    const issues = run((p) => {
      thorns(p).tools.push(
        { id: 'trumpet', name: '나팔', kind: 'sound', icon: 'tool_carrot' },
        { id: 'rope', name: '밧줄', kind: 'tool', icon: 'tool_carrot' },
      );
    });
    expect(codes(issues, 'warn')).toContain('F3');
  });
  it('F4 숨은 정답 도구가 숨어 있지 않으면', () => {
    const issues = run((p) => {
      const t = thorns(p).tools.find((x) => x.id === 'bandage');
      if (t) delete t.found_at;
    });
    expect(codes(issues, 'error')).toContain('F4');
  });
  it('F5 힌트 3단계가 숨은 도구를 반짝이면', () => {
    const issues = run((p) => {
      const h = thorns(p).hints;
      if (h) h[2].glow = 'bandage';
    });
    expect(codes(issues, 'error')).toContain('F5');
  });
  it('F6 미션 문제의 답이 9를 넘으면', () => {
    const issues = run((p) => {
      const q = numMission(thorns(p))?.problems[0];
      if (q) {
        q.a = 8;
        q.b = 5;
      }
    });
    expect(codes(issues, 'error')).toContain('F6');
  });
  it('F6 답 숫자의 정답 대사가 없으면', () => {
    const issues = run((p) => {
      const m = numMission(thorns(p));
      if (m) delete m.right['5'];
    });
    expect(codes(issues, 'error')).toContain('F6');
  });
  it('F6 같이 셀 숫자 조각이 없으면', () => {
    const issues = run((p) => {
      for (const t of p.lineTables) t.rows = t.rows.filter((r) => r.id !== 'vo_num_4');
    });
    expect(codes(issues, 'error')).toContain('F6');
  });
  it('F6 문제가 하나뿐이면 경고', () => {
    const issues = run((p) => {
      const m = numMission(thorns(p));
      if (m) m.problems = m.problems.slice(0, 1);
    });
    expect(codes(issues, 'warn')).toContain('F6');
  });
  it('F7 맨손 반응이 없으면 경고', () => {
    const issues = run((p) => {
      const o = thorns(p).objects.find((x) => x.id === 'mole_hole');
      if (o && o.role === 'target') delete o.bare_hand;
    });
    expect(codes(issues, 'warn')).toContain('F7');
  });
});

describe('F8. 몸으로 하는 동작은 장면당 1개', () => {
  it('그리기 장면에 연타를 더하면', () => {
    const issues = run((p) => {
      thorns(p).steps.solve?.interactions.push({ type: 'tap_mash' });
    });
    expect(codes(issues, 'error')).toContain('F8');
  });
});

describe('F9. 가방 칸이 모든 도구를 담는다', () => {
  it('도구가 칸보다 많으면', () => {
    const issues = run((p) => {
      p.config.bag.slots = 5;
    });
    expect(codes(issues, 'error')).toContain('F9');
  });
});

describe('F10. 숫자 카드에 맞는 조합이 있다', () => {
  it('이어지는 세 장이 없는 카드', () => {
    const issues = run((p) => {
      const use = dragon(p).steps.shield?.interactions[0];
      if (use) use.cards = [1, 3, 5, 7, 9];
    });
    expect(codes(issues, 'error')).toContain('F10');
  });
});

describe('결말 장면과 이어지는 조작 (기획안 v0.18 1-5)', () => {
  const dream = (p: Project) => {
    const s = p.scenes.find((x) => x.data.id === 'ch01_s5_dream');
    if (!s) throw new Error('1-5 장면이 없어요');
    return s.data;
  };
  it('결말 장면(도구 쓰기 단계 없음)은 정답·엉뚱한 답·힌트 검사를 받지 않는다', () => {
    const issues = run(() => {}).filter((i) => i.where === 'ch01_s5_dream' && i.level === 'error');
    expect(issues).toEqual([]);
  });
  it('A5 repeat_ok가 없으면 1-4·1-5 숫자 카드가 연달아라 오류', () => {
    const issues = run((p) => {
      dream(p).repeat_ok = undefined;
    });
    expect(codes(issues, 'error')).toContain('A5');
  });
  it('F10 더하기 카드 목표 중 하나라도 만들 수 없으면', () => {
    const issues = run((p) => {
      const use = dream(p).steps.wake?.interactions[0];
      if (use) use.targets = [5, 9];
    });
    expect(codes(issues, 'error')).toContain('F10');
  });
  it('D3 스티커 놓는 자리 물체가 없으면', () => {
    const issues = run((p) => {
      const use = dream(p).steps.dream?.interactions[0];
      if (use) use.zone = 'no_cloud';
    });
    expect(codes(issues, 'error')).toContain('D3');
  });
});

describe('K. 장면 점검표 "데이터로 막기" (기획안 v0.17)', () => {
  it('K1 끝 그림이 없으면, 흐름에 goal 칸이 없으면, 목적지가 무대 밖이면', () => {
    const none = run((p) => {
      thorns(p).goal = undefined;
    });
    expect(none.filter((i) => i.code === 'K1' && i.level === 'error')).toHaveLength(1);
    const noFlow = run((p) => {
      const s = thorns(p);
      s.flow = s.flow.filter((f) => f !== 'goal');
    });
    expect(codes(noFlow, 'error')).toContain('K1');
    const outside = run((p) => {
      const g = thorns(p).goal;
      if (g) g.at = { x: 2450, y: 300 }; // 가방 띠
    });
    expect(codes(outside, 'error')).toContain('K1');
  });
  it('K1 목적지가 대상 물체 상자 안이면 경고 (1-4 둥근 문이 용 뒤)', () => {
    const issues = run(() => {});
    expect(
      issues.some((i) => i.code === 'K1' && i.level === 'warn' && i.where === 'ch01_s4_dragon'),
    ).toBe(true);
  });
  it('K4 정답에 단서가 없거나, 단서 연출을 부르는 곳이 없거나, 맨손 정답이 아닌데 단서 연출이 비었으면', () => {
    const missing = run((p) => {
      const a = thorns(p).answers.find((x) => x.id === 'ans_mole');
      if (a && a.kind !== 'silly') a.clue = undefined;
    });
    expect(codes(missing, 'error')).toContain('K4');
    const orphan = run((p) => {
      const a = thorns(p).answers.find((x) => x.id === 'ans_mole');
      // 정답 연출은 손짓·기다림으로 나오는 곳이 아니라 단서가 될 수 없다
      if (a && a.kind !== 'silly') a.clue = { anims: ['a_cut_path'], note: '…' };
    });
    expect(codes(orphan, 'error')).toContain('K4');
    const empty = run((p) => {
      const a = thorns(p).answers.find((x) => x.id === 'ans_mole');
      if (a && a.kind !== 'silly') a.clue = { anims: [], note: '…' };
    });
    expect(codes(empty, 'error')).toContain('K4');
    // 맨손 정답(분수 레버)은 비워도 됨 — 진짜 데이터가 통과
    expect(
      codes(
        run(() => {}),
        'error',
      ),
    ).not.toContain('K4');
  });
  it('K4·K6 연출에 화면 변화가 없으면 (말로만)', () => {
    const issues = run((p) => {
      const s = thorns(p);
      s.anims.b_mole_peek = [{ do: 'line', id: 'vo_ch01_s2_bare_mole' }];
      s.anims.s_thorn_grow = [
        { do: 'move_hero', to: 'thorn_wall' },
        { do: 'line', id: 'vo_ch01_s2_silly_grow' },
      ];
    });
    expect(issues.filter((i) => i.code === 'K4').length).toBeGreaterThan(0);
    expect(issues.filter((i) => i.code === 'K6').length).toBeGreaterThan(0);
  });
  it('K6 엉뚱한 답에 화면 변화 설명(change)이 없으면', () => {
    const issues = run((p) => {
      const a = thorns(p).answers.find((x) => x.id === 'sil_water_thorns');
      if (a && a.kind === 'silly') a.change = undefined;
    });
    expect(codes(issues, 'error')).toContain('K6');
  });
});

describe('F11. 시범이 정답을 보여 주지 않는다 (기획안 v0.15)', () => {
  it('가방 시범이 정답 조합이면', () => {
    const issues = run((p) => {
      const d = thorns(p).demos;
      if (d?.bag) d.bag = { tool: 'carrot', target: 'mole_hole' };
    });
    expect(codes(issues, 'error')).toContain('F11');
  });
  it('합치기 시범이 진짜 조합이면', () => {
    const issues = run((p) => {
      const d = thorns(p).demos;
      if (d?.combine) d.combine = { ...d.combine, tool: 'glove', onto: 'scissors' };
    });
    expect(codes(issues, 'error')).toContain('F11');
  });
  it('그리기 시범 선이 받침 사이를 지나면', () => {
    const issues = run((p) => {
      const cue = thorns(p).anims.demo_draw?.find((c) => c.do === 'hand_draw');
      if (cue && cue.do === 'hand_draw')
        cue.path = [
          { x: 700, y: 900 },
          { x: 800, y: 700 },
        ];
    });
    expect(codes(issues, 'error')).toContain('F11');
  });
  it('D3: 흐름에 demo:bag이 있는데 demos.bag이 없거나, goal이 있는데 장면 goal이 없으면', () => {
    const issues = run((p) => {
      const s = thorns(p);
      if (s.demos) s.demos.bag = undefined;
      s.goal = undefined;
    });
    const msgs = issues.filter((i) => i.code === 'D3').map((i) => i.message);
    expect(msgs.some((m) => m.includes('demos.bag'))).toBe(true);
    expect(msgs.some((m) => m.includes('goal'))).toBe(true);
  });
});

describe('M. 챕터 지도 (PR5)', () => {
  const ch01 = (p: Project) => {
    const c = p.chapters.find((x) => x.data.id === 'ch01')?.data;
    if (!c) throw new Error('ch01 없음');
    return c;
  };
  it('M1 장면 번호가 겹치면', () => {
    const issues = run((p) => {
      const pl = ch01(p).map.places[2];
      if (pl) pl.scene_no = 2;
    });
    expect(codes(issues, 'error')).toContain('M1');
  });
  it('M1 장소가 5개가 아니면 경고', () => {
    const issues = run((p) => {
      ch01(p).map.places.pop();
    });
    expect(codes(issues, 'warn')).toContain('M1');
  });
  it('M2 장면의 장소가 지도에 없으면', () => {
    const issues = run((p) => {
      ch01(p).map.places = ch01(p).map.places.filter((pl) => pl.scene_no !== 2);
    });
    expect(codes(issues, 'error')).toContain('M2');
  });
  it('M3 장소가 자막 자리와 겹치면', () => {
    const issues = run((p) => {
      const pl = ch01(p).map.places[0];
      if (pl) pl.y = 1350;
    });
    expect(codes(issues, 'error')).toContain('M3');
  });
  it('M4 장소 그림이 없으면', () => {
    const issues = run((p) => {
      const pl = ch01(p).map.places[0];
      if (pl) pl.img = 'ch01_map_obj_nowhere';
    });
    expect(codes(issues, 'error')).toContain('M4');
  });
});

describe('G. 움직임·안전', () => {
  it('G1 없는 프리셋', () => {
    const issues = run((p) => {
      const o = thorns(p).objects.find((x) => x.id === 'cloud_1');
      if (o && o.role === 'deco') o.alive = { preset: 'twirl' };
    });
    expect(codes(issues, 'error')).toContain('G1');
  });
  it('G1 아직 엔진에 없는 프리셋', () => {
    const issues = run((p) => {
      const o = thorns(p).objects.find((x) => x.id === 'cloud_1');
      if (o && o.role === 'deco') o.alive = { preset: 'flutter' };
    });
    expect(codes(issues, 'error')).toContain('G1');
  });
  it('G1 조절값이 범위를 넘으면', () => {
    const issues = run((p) => {
      const o = thorns(p).objects.find((x) => x.id === 'cloud_1');
      if (o && o.role === 'deco') o.alive = { preset: 'sway', deg: 90 };
    });
    expect(codes(issues, 'error')).toContain('G1');
  });
  it('G2 힌트 반짝임이 번쩍임 상한을 넘으면', () => {
    const issues = run((p) => {
      p.config.safety.max_flash_per_sec = 0.5;
    });
    expect(codes(issues, 'error')).toContain('G2');
  });
  it('G3 정답 대상만 크게 움직이면 경고', () => {
    const issues = run((p) => {
      const o = thorns(p).objects.find((x) => x.id === 'thorn_wall');
      if (o && o.role === 'target') o.alive = { preset: 'sway', deg: 15 };
    });
    expect(codes(issues, 'warn')).toContain('G3');
  });
  it('G4 연출이 너무 길면 경고', () => {
    const issues = run((p) => {
      thorns(p).anims.a_mole_tunnel?.push(
        { do: 'wait', len: 'long' },
        { do: 'wait', len: 'long' },
        { do: 'wait', len: 'long' },
      );
    });
    expect(codes(issues, 'warn')).toContain('G4');
  });
});

describe('H. 바깥 연결 없음·엔진 분리', () => {
  it('H1 데이터에 인터넷 주소', () => {
    const issues = run((p) => {
      p.rawTexts.push({ file: 'content/x.json', text: '{"img": "https://example.com/a.png"}' });
    });
    expect(codes(issues, 'error')).toContain('H1');
  });
  it('H2 엔진 코드에 장면 ID', () => {
    const issues = run((p) => {
      p.sources.push({ file: 'src/bad.ts', text: "if (target === 'thorn_wall') {}" });
    });
    expect(codes(issues, 'error')).toContain('H2');
  });
});
