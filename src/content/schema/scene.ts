import { z } from 'zod';
import { Cue } from '../../cues/catalog';
import { AnswerType, AssetId, BEATS, Id, LineRef, MotionSpec, Pos, ToolKind } from './common';

/**
 * 장면 JSON 형식 (기획안 10장 v2를 넓힘). 칸 설명은 설계안 6-2절.
 * 모르는 칸 이름은 오류다(strict). 판정 숫자는 여기 없고 config에 있다(6-1절).
 */

const Box = {
  x: z.number(),
  y: z.number(),
  w: z.number().positive(),
  h: z.number().positive(),
};

export const Tool = z.strictObject({
  id: Id,
  name: z.string().min(1),
  kind: ToolKind,
  icon: AssetId,
  /** 숨은 정답 도구: 처음엔 가방에 없고 이 숨김 자리(hide_spot)에서 찾는다 (형 결정 4) */
  found_at: Id.optional(),
  /** 냄비로 합쳐서 생기는 도구: 처음엔 가방에 없다 */
  made: z.literal(true).optional(),
});

/**
 * 다른 역할이지만 장난 포인트를 겸함 (v0.18 1-1 깃발·고양이·문지기 첫 탭) — check-content F2가 센다.
 * 엔진은 읽지 않는다
 */
const PrankPoint = z.literal(true).optional();

export const SceneObject = z.discriminatedUnion('role', [
  z.strictObject({
    id: Id,
    role: z.literal('target'),
    name: z.string().min(1),
    img: AssetId,
    ...Box,
    /**
     * 맨손 반응: 연출 하나, 또는 목록 — 첫 번째로 만지면 첫 연출, 두 번째부터 다음 것,
     * 끝까지 가면 마지막 것 (v0.15 "정답엔 단서가 먼저": 덤불 두 번째 "가지가 아파 보여")
     */
    bare_hand: z.union([Id, z.array(Id).min(1)]).optional(),
    /** 살아 있음 — 음식 공통 반응을 "먹을 입이 없네!"가 아니라 "냠냠"으로 (v0.15) */
    living: z.literal(true).optional(),
    /** 이 물체가 말하는 화자 (대사표 화자 칸) — 그 화자의 대사가 나오면 이 물체가 들썩 (PR-A2) */
    voice: z.string().min(1).optional(),
    alive: MotionSpec.optional(),
    hidden: z.literal(true).optional(),
    prank_point: PrankPoint,
    /** 처음엔 안 보이지만 누를 수 있음 — 어두운 구석의 실 끝 (v0.18 1-3). show 큐가 보이게 */
    veiled: z.literal(true).optional(),
  }),
  z.strictObject({
    id: Id,
    role: z.literal('draw_target'),
    name: z.string().min(1),
    a: Pos,
    b: Pos,
  }),
  z.strictObject({
    id: Id,
    role: z.literal('hide_spot'),
    name: z.string().min(1),
    img: AssetId,
    ...Box,
    /** 숨은 도구를 주울 때 공통 "오, 이게 뭐지?" 대신 이 연출 (v0.18 5-3절 ① — 1-1 깃발, 1-3 실패) */
    pickup_anim: Id.optional(),
    prank_point: PrankPoint,
  }),
  /** 단서 물체 (PR-A2, 1-2 보라 리본): 누를 때마다 다음 연출, 끝까지 가면 마지막 것을 되풀이 */
  z.strictObject({
    id: Id,
    role: z.literal('clue'),
    name: z.string().min(1),
    img: AssetId,
    ...Box,
    anims: z.array(Id).min(1),
    alive: MotionSpec.optional(),
    prank_point: PrankPoint,
  }),
  z.strictObject({
    id: Id,
    role: z.literal('prank'),
    name: z.string().min(1),
    img: AssetId,
    ...Box,
    anim: Id,
    alive: MotionSpec.optional(),
  }),
  z.strictObject({
    id: Id,
    role: z.literal('deco'),
    name: z.string().min(1),
    img: AssetId,
    ...Box,
    anim: Id.optional(),
    alive: MotionSpec.optional(),
    hidden: z.literal(true).optional(),
    /** false면 위에 그려져도 누르기·끌어다 놓기를 가로막지 않음 (1-2 굴 위 두더지, v0.15) */
    touch: z.literal(false).optional(),
    /**
     * 멈춘 장면에서도 계속 움직이는 "문제 물체" (v0.18 1-3 빙빙 도는 물레 바퀴). 연출 stop이 천천히 멈춤.
     * 이야기의 문제 자체라 정답만 튀는지 검사(G3)와 상관없음
     */
    restless: MotionSpec.optional(),
  }),
]);

/** 조작 방식 사용: 이름(type) + 변형 + 내용 칸. 내용 칸은 interactions/catalog가 검사한다. */
export const InteractionUse = z
  .object({ type: z.string(), variant: z.string().optional() })
  .catchall(z.unknown());

const HintLook = z.strictObject({ look: Id, line: LineRef.optional() });
const HintPoint = z.strictObject({ point: Id, line: LineRef });
const HintGlow = z.strictObject({ glow: Id, line: LineRef.optional() });
/** 힌트 3단계: ① 쳐다보기 ② 가리키며 혼잣말 ③ 가방 속 정답 도구 반짝 (기획안 4장) */
export const Hints = z.tuple([HintLook, HintPoint, HintGlow]);

export const Step = z.strictObject({
  interactions: z.array(InteractionUse).min(1),
  /** answer: 정답·숨은 정답이 나오면 끝 / done: 조작이 끝나면 끝 (카드 완성, 연타 시간 끝) */
  until: z.enum(['answer', 'done']),
  done_anim: Id.optional(),
  board_puzzle: z.string().min(1).optional(),
  hints: Hints.optional(),
});

const ToolRef = z.union([Id, z.literal('hand')]);
/** 조작으로 낸 답: draw:<그리기 받침> (그려서 잇기) 또는 roll:<대상> (기울여 굴리기, v0.18 1-3) */
const DrawVia = z.string().regex(/^(draw|roll):[a-z][a-z0-9_]*$/);

const GoodAnswer = z.strictObject({
  id: Id,
  kind: z.enum(['correct', 'hidden']),
  tool: ToolRef.optional(),
  target: Id.optional(),
  via: DrawVia.optional(),
  type: AnswerType,
  method_key: Id,
  anim: Id,
  /** method_key가 다른 답과 겹쳐도 되는 이유 (예: 원작 재현) — 기획안 10장 */
  shared_reason: z.string().min(1).optional(),
  /**
   * 단서 (기획안 v0.17 점검표 4 "정답마다 단서", 설계안 5-2절 ⑨): 그 정답의 이유가 보이고 들리는 연출과
   * 사람이 읽는 한 줄. 빠지면 check-content K4 오류. 맨손 정답은 anims를 비워도 됨
   */
  clue: z.strictObject({ anims: z.array(Id), note: z.string().min(1) }).optional(),
});

const SillyAnswer = z.strictObject({
  id: Id,
  kind: z.literal('silly'),
  tool: ToolRef.optional(),
  target: Id.optional(),
  via: DrawVia.optional(),
  anim: Id,
  /** 화면에 보이는 변화 한 줄 (기획안 v0.17 점검표 6·7, 설계안 5-2절 ⑨). 빠지면 check-content K6 오류 */
  change: z.string().min(1).optional(),
});

export const Answer = z
  .discriminatedUnion('kind', [GoodAnswer, SillyAnswer])
  .superRefine((a, ctx) => {
    const byTool = a.tool !== undefined && a.target !== undefined;
    const byDraw = a.via !== undefined;
    if (byTool === byDraw) {
      ctx.addIssue({
        code: 'custom',
        message: '답은 "tool + target" 또는 "via" 중 하나로만 적어요',
      });
    }
  });

/** 미션 문제 하나: 숫자 a·b와 묻는 대사 */
export const MissionProblem = z.strictObject({
  a: z.number().int().min(0),
  b: z.number().int().min(0),
  line: LineRef,
});

/**
 * 숫자 미션 (기획안 v0.13 미션 셔플): 나올 때마다 problems 중 하나를 무작위로, 바로 전 문제는 빼고.
 * 맞히면 right에서 답 숫자의 대사. 같이 세기는 엔진 공용(같이 세어 볼까? + 숫자 조각).
 */
export const NumberMission = z.strictObject({
  id: Id,
  kind: z.enum(['add', 'sub']),
  /** 세는 물건 그림 */
  item: AssetId,
  problems: z.array(MissionProblem).min(1),
  /** 답 숫자("3") → 정답 대사 */
  right: z.record(z.string().regex(/^\d+$/), LineRef),
});

/** 자물쇠 구멍 모양 (코드가 그림) */
export const LOCK_SHAPES = ['star', 'heart', 'circle'] as const;

/** 고르기 미션의 고를 것 하나: 묻는 대사(ask)와 맞혔을 때 대사(right) */
export const MissionChoice = z.strictObject({
  id: Id,
  img: AssetId,
  /** shape: 이 열쇠가 맞는 자물쇠 구멍 모양 */
  shape: z.enum(LOCK_SHAPES).optional(),
  /** color: 같은 그림을 물들일 색 "#rrggbb" */
  tint: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .optional(),
  ask: LineRef,
  right: LineRef,
});

/**
 * 고르기 미션 (기획안 v0.18 1-1 shape·1-3 color, 설계안 5-3절 ③): 나올 때마다 choices 중 하나를 묻는다
 * (무작위, 바로 전 것 빼기 — 숫자 미션 셔플과 같은 저장 칸). 판에는 고를 것들이 크게 한 줄.
 */
export const ChoiceMission = z
  .strictObject({
    id: Id,
    kind: z.enum(['shape', 'color']),
    choices: z.array(MissionChoice).min(2),
  })
  .superRefine((m, ctx) => {
    for (const c of m.choices) {
      if (m.kind === 'shape' && !c.shape)
        ctx.addIssue({ code: 'custom', message: `모양 미션의 "${c.id}"에 shape가 없어요` });
      if (m.kind === 'color' && !c.tint)
        ctx.addIssue({ code: 'custom', message: `색 미션의 "${c.id}"에 tint(#rrggbb)가 없어요` });
    }
  });

/** 학습 미션: 숫자(add·sub) 또는 고르기(shape·color) */
export const Mission = z.discriminatedUnion('kind', [NumberMission, ChoiceMission]);

/**
 * 장면 순서 한 칸: line:<lines 이름> / play:<단계> / mission:<미션> / revive / anim:<연출> / outro_next /
 * goal(끝 그림, v0.15), 끝에 ?first(처음 할 때만) 또는 ?replay(다시 할 때만) — 설계안 6-2절 (PR-A2)
 */
export const FlowItem = z
  .string()
  .regex(
    /^(line:[a-z][a-z0-9_]*|play:[a-z][a-z0-9_]*|mission:[a-z][a-z0-9_]*|anim:[a-z][a-z0-9_]*|revive|outro_next|goal|demo:(bag|tilt))(\?(first|replay))?$/,
    'flow 칸은 line:이름, play:단계, mission:미션, anim:연출, revive, outro_next, goal, demo:bag, demo:tilt 중 하나예요 (끝에 ?first·?replay 가능)',
  );

/** 끝 그림 (기획안 v0.15 R1): 목적지 대사와 자리 — 부기가 그 자리를 가리킨다 */
export const Goal = z.strictObject({ line: LineRef, at: Pos });

/**
 * 처음 한 번 시범 (기획안 v0.15, 설계안 5-2절 ③). 정답을 보여 주면 안 된다 (check-content F11).
 * - bag: 손이 tool을 가방에서 끌어 target에 놓음 → 그 조합의 진짜 반응 (흐름 칸 demo:bag)
 * - combine: 손이 tool을 onto 위로 겹쳐 "퐁" — after_used 도구를 다 써 본 뒤 또는 놀이 시간이 지나면
 * - draw: 연출 하나 (손이 빈 곳에 선을 그음) — 엉뚱한 반응을 몇 번 봤거나 놀이 시간이 지나면
 */
export const Demos = z.strictObject({
  bag: z.strictObject({ tool: Id, target: Id }).optional(),
  combine: z.strictObject({ tool: Id, onto: Id, after_used: z.array(Id).min(1) }).optional(),
  draw: z.strictObject({ anim: Id }).optional(),
  /** 기울이기 시범 (v0.18 1-3, 흐름 칸 demo:tilt) — 정답이 아닌 것을 기울여 보임 */
  tilt: z.strictObject({ anim: Id }).optional(),
});

export const SceneSchema = z.strictObject({
  id: Id,
  chapter: z.string().regex(/^ch\d{2}$/),
  scene_no: z.number().int().min(1).max(9),
  /** 시작 화면·지도에 보이는 장면 이름 (예: "가시덤불") */
  title: z.string().min(1),
  /** 임시 그림 이름표 기본값 — 형 메뉴 라벨이 "장면대로"일 때 (형 결정 2026-12-04) */
  labels: z.boolean(),
  beat: z.enum(BEATS),
  time_budget_sec: z.number().int().positive(),
  map_node: Pos.optional(),
  background: AssetId,
  actors: z.strictObject({ hero: Pos, boogi: Pos }),
  lines: z.record(Id, LineRef),
  /** 지도에서 다음에 반짝일 장소 번호 → 끝 대사 (flow의 outro_next, PR-A2) */
  outro_next: z.record(z.string().regex(/^\d$/), LineRef).optional(),
  /** 끝 그림: 흐름 칸 goal, 귀 버튼, 부기 첫 누르기가 쓴다 (v0.15) */
  goal: Goal.optional(),
  /** 처음 한 번 시범 (v0.15) */
  demos: Demos.optional(),
  /**
   * 가만히 단서 (v0.15, v0.18 5-3절 ①): 도구 쓰기 단계에서 가만히 config clue.idle_sec[wait]초마다 되풀이되는
   * 단서 연출 — 1-1 고양이(short 12초), 1-4 꼬르륵(long 25초)
   */
  idle_clue: z.strictObject({ anim: Id, wait: z.enum(['short', 'long']) }).optional(),
  /** 챕터 결말 장면 (v0.18 1-5): 끝나면 화면 사진이 결말 그림이 되고 챕터 도장 */
  ending: z.literal(true).optional(),
  /** 이어지는 장면에서 같은 조작을 다시 쓰는 이유 — check-content A5 "연달아 금지"를 봐 줌 (v0.18) */
  repeat_ok: z.record(z.string(), z.string().min(1)).optional(),
  /** 가방 도구. 결말 장면(도구 쓰기 단계가 없는 장면, v0.18 1-5)은 비워도 된다 */
  tools: z.array(Tool),
  combos: z.array(z.strictObject({ a: Id, b: Id, result: Id, anim: Id })),
  objects: z.array(SceneObject).min(1),
  steps: z.record(Id, Step),
  flow: z.array(FlowItem).min(1),
  /** 정답·숨은 정답·엉뚱한 답. 결말 장면은 비워도 된다 (v0.18) */
  answers: z.array(Answer),
  /** 힌트 3단계 — 도구 쓰기 단계가 있는 장면만 (check-content F5) */
  hints: Hints.optional(),
  missions: z.array(Mission),
  fallback: z.record(ToolKind, Id).optional(),
  anims: z.record(Id, z.array(Cue).min(1)),
});

export type Scene = z.infer<typeof SceneSchema>;
export type SceneObject = z.infer<typeof SceneObject>;
export type Answer = z.infer<typeof Answer>;
export type Tool = z.infer<typeof Tool>;
export type Step = z.infer<typeof Step>;
export type Mission = z.infer<typeof Mission>;
export type NumberMission = z.infer<typeof NumberMission>;
export type ChoiceMission = z.infer<typeof ChoiceMission>;

/** 숫자 미션인가 (아니면 고르기 미션) */
export function isNumberMission(m: Mission): m is NumberMission {
  return m.kind === 'add' || m.kind === 'sub';
}
export type Hints = z.infer<typeof Hints>;

/** 지도 위 장소 하나 (기획안 v0.12). 장면 파일은 scene_no로 자기 장소를 찾는다 — 아직 없는 장면의 장소도 있다 */
export const MapPlace = z.strictObject({
  scene_no: z.number().int().min(1),
  /** 지도 이름표 ("가시덤불") — 앞에 "1-2"는 엔진이 붙인다 */
  title: z.string().min(1),
  img: AssetId,
  x: z.number(),
  y: z.number(),
  w: z.number().positive(),
  h: z.number().positive(),
  /** 깬 뒤 움직임 (장면 물체의 alive와 같음) */
  alive: MotionSpec.optional(),
});
export type MapPlace = z.infer<typeof MapPlace>;

/** 챕터 지도 (설계안 5-1·6-3절): 한 화면, 장소들을 징검돌 길로 잇는다 */
export const ChapterMap = z.strictObject({
  background: AssetId,
  /** 징검돌 그림 (장소 사이에 엔진이 되풀이해 놓음) */
  stone: AssetId,
  places: z.array(MapPlace).min(1),
  /** 지도 그림 속 잠든 성 자리 — 깬 장소부터 이쪽으로 색이 번진다 (PR-A2) */
  castle: Pos.optional(),
});
export type ChapterMap = z.infer<typeof ChapterMap>;

export const ChapterSchema = z.strictObject({
  id: z.string().regex(/^ch\d{2}$/),
  slug: Id,
  title: z.string().min(1),
  source: z.string().min(1),
  order: z.number().int().min(1),
  palette: z.array(z.string()),
  spell: z
    .strictObject({ scene_no: z.number().int().min(1), ko: z.string(), en: z.string() })
    .optional(),
  reward_item: Id.optional(),
  story_clue: Id.optional(),
  gives_items: z.array(z.strictObject({ id: Id, name: z.string().min(1) })),
  /** 이 챕터의 프롤로그 이야기 ID (content/chapters/<챕터>/stories/, PR-A2) */
  prologue: Id.optional(),
  map: ChapterMap,
});
export type Chapter = z.infer<typeof ChapterSchema>;

/** 도구 종류별 공통 반응 (content/common/fallbacks.json) */
export const FallbacksSchema = z.strictObject({
  by_kind: z.record(ToolKind, Id),
  /** 살아 있지 않은 대상에 쓸 때 종류별 반응 (v0.15: 음식 → "여긴 먹을 입이 없네!") */
  by_kind_thing: z.partialRecord(ToolKind, Id).optional(),
  bare_hand: Id,
  pickup: Id,
  anims: z.record(Id, z.array(Cue).min(1)),
});
export type Fallbacks = z.infer<typeof FallbacksSchema>;
