import { z } from 'zod';

/**
 * 조작 방식 설명표 (Phaser 없음 — 게임과 check-content가 같이 읽는다). 설계안 4절.
 *
 * - ready: 엔진에 구현돼서 장면 JSON에서 쓸 수 있는지. false는 이름과 원칙만 예약.
 * - needs: 마이크·기울기·카메라 같은 장비가 필요한지.
 * - fallback: 장비를 못 쓸 때 차례로 넘어갈 대체 사슬. 맨 끝은 장비가 필요 없는 조작이어야 한다
 *   (11절 A7, 형 결정 2026-12-03). 게임은 사슬에서 아직 엔진에 없는(ready: false) 조작을 건너뛴다.
 * - body: 몸으로 하는 동작(그리기·문지르기·불기·기울이기·연타·리듬 탭·표정) → 장면당 1개까지 (11절 F8).
 * - variants: 같은 조작을 한 챕터에서 두 번 쓸 때 두 번째는 다른 변형이어야 한다 (형 결정 6).
 * - params: 장면 JSON에 적는 "내용" 칸 (카드 숫자 등). 판정 숫자는 여기 없고 config에 있다.
 * - basic: tool_use처럼 거의 모든 장면에 깔리는 기본 조작 → 겹침 규칙의 예외.
 */
export type Device = 'none' | 'mic' | 'tilt' | 'camera';

export interface InteractionInfo {
  title: string;
  ready: boolean;
  needs: Device;
  fallback?: readonly string[];
  body?: boolean;
  variants: readonly string[];
  params: z.ZodType;
  basic?: boolean;
}

export const DEVICE_NAMES: Record<Device, string> = {
  none: '장비 없음',
  mic: '마이크',
  tilt: '기울기 센서',
  camera: '카메라',
};

const none = z.strictObject({});

const NumberCardsParams = z
  .strictObject({
    cards: z.array(z.number().int().min(1).max(9)).min(3),
    pick: z.number().int().min(2),
    target_sum: z.number().int().min(2).optional(),
    /** 카드를 config number_cards.help_line_sec 동안 안 누르면 하는 도움 대사 (v0.15 "하나 다음엔 뭐가 올까?") */
    help_line: z.string().min(1).optional(),
    /** (sum, v0.18 1-5) 만들 합 후보 — 처음은 첫 번째, 다시 할 때는 바로 전과 다른 것 */
    targets: z.array(z.number().int().min(2)).min(1).optional(),
    /** (sum) 합만큼 깨는 사람들: 물체 ID + 깬 그림. 목표보다 뒤에 있는 사람은 숨긴다 */
    wake: z.array(z.strictObject({ obj: z.string().min(1), awake: z.string().min(1) })).optional(),
    /** (sum) 목표 수 → 묻는 대사 / 넘쳤을 때 대사 */
    ask: z.record(z.string().regex(/^\d+$/), z.string().min(1)).optional(),
    more: z.record(z.string().regex(/^\d+$/), z.string().min(1)).optional(),
    /** (sum) 모자랄 때 대사 */
    less_line: z.string().min(1).optional(),
  })
  .superRefine((p, ctx) => {
    if (p.pick > p.cards.length) {
      ctx.addIssue({ code: 'custom', message: 'pick이 카드 수보다 많아요' });
    }
  });

/** 아직 엔진에 없는 조작을 짧게 적는 도우미 */
function later(
  title: string,
  extra: Partial<Pick<InteractionInfo, 'needs' | 'fallback' | 'body'>> = {},
): InteractionInfo {
  return { title, ready: false, needs: 'none', variants: [], params: none, ...extra };
}

export const INTERACTIONS: Record<string, InteractionInfo> = {
  // ── 프로토타입에서 만드는 5종 ──
  tool_use: {
    title: '도구 쓰기',
    ready: true,
    needs: 'none',
    variants: ['basic'],
    params: none,
    basic: true,
  },
  combine: {
    title: '뚝딱 냄비',
    ready: true,
    needs: 'none',
    variants: ['basic', 'triple'],
    params: none,
  },
  draw_connect: {
    title: '그려서 잇기',
    ready: true,
    needs: 'none',
    body: true,
    variants: ['bridge', 'ladder'],
    params: none,
  },
  tap_mash: {
    title: '연타',
    ready: true,
    needs: 'none',
    body: true,
    variants: ['basic', 'rhythm'],
    params: none,
  },
  number_cards: {
    title: '숫자 카드',
    ready: true,
    needs: 'none',
    variants: ['run', 'sum', 'match'],
    params: NumberCardsParams,
  },
  // 이야기 장면에서 아이가 한 번 콕 눌러 넘기기 (PR-A2, 1-4 초대장) — 퍼즐이 아니라 겹침 규칙 예외
  // 스티커 놓기 (v0.18 1-5 꿈 꾸미기): 쟁반의 스티커를 놓는 자리(zone)에 끌어다 놓기·콕-콕
  place_sticker: {
    title: '스티커 놓기',
    ready: true,
    needs: 'none',
    variants: ['basic'],
    params: z.strictObject({
      zone: z.string().min(1),
      stickers: z.array(z.string().min(1)).min(1),
      silly: z.array(z.string().min(1)),
      smile_at: z.array(z.number().int().min(1)),
      smile_line: z.string().min(1),
      giggle_line: z.string().min(1),
      react: z.string().min(1),
      demo_line: z.string().min(1).optional(),
      wake_anim: z.string().min(1),
      wake_anim_silly: z.string().min(1),
      thanks_line: z.string().min(1),
      silly_line: z.string().min(1),
    }),
  },
  // 주문 따라 하기 (v0.18 1-5): 글자 덩어리를 탭으로 하나씩 켬, 기다리면 저절로. 마이크 안 씀
  spell: {
    title: '주문 따라 하기',
    ready: true,
    needs: 'none',
    variants: ['basic'],
    params: z.strictObject({ parts: z.array(z.string().min(1)).min(1) }),
  },
  // 기울여 굴리기 (v0.18 1-3): 기울기 센서로 공을 굴려 목표에 닿게. 센서가 없으면 안에서 끌어 굴리기로
  tilt_roll: {
    title: '기울여 굴리기',
    ready: true,
    needs: 'tilt',
    fallback: ['drag_roll'],
    body: true,
    variants: ['basic'],
    params: z.strictObject({
      /** 굴러가는 물체 (대상) */
      ball: z.string().min(1),
      /** 닿으면 답 "roll:<goal>"인 물체 (대상) */
      goal: z.string().min(1),
      /** 공이 굴러다니는 가로 범위 */
      track: z.strictObject({ x0: z.number(), x1: z.number() }),
      /** 너무 세게 기울였을 때 연출 (답 아님) */
      strong_anim: z.string().min(1).optional(),
      /** 센서가 없어 끌어 굴리기로 바뀌면 그 장면에서 한 번 하는 대사 */
      drag_line: z.string().min(1).optional(),
    }),
  },
  tap_go: {
    title: '콕 누르기',
    ready: true,
    needs: 'none',
    variants: ['basic'],
    // line: 단계를 시작하며 부기가 말할 대사 (말하는 동안에도 누르면 바로 넘어감)
    params: z.strictObject({ target: z.string().min(1), line: z.string().min(1).optional() }),
    basic: true,
  },

  // ── 나중 (기획안 4장 판정표) — 이름·장비·대체 사슬만 예약 ──
  draw_free: later('자유 그리기', { body: true }),
  tilt: later('기울이기', { needs: 'tilt', fallback: ['arrow_buttons'], body: true }),
  rhythm_tap: later('리듬 탭', { body: true }),
  timing_tap: later('타이밍 탭'),
  blow: later('불기', { needs: 'mic', fallback: ['face_expression', 'rub'], body: true }),
  voice_level: later('목소리 크기', { needs: 'mic', fallback: ['three_step_handle'] }),
  sound_draw: later('소리로 그리기', { needs: 'mic', fallback: ['screen_tap'] }),
  face_expression: later('표정 (확장 아이디어)', {
    needs: 'camera',
    fallback: ['expression_cards'],
    body: true,
  }),
  listen_pick: later('소리 듣고 고르기'),
  rub: later('문지르기', { body: true }),
  memory_flip: later('기억 찾기'),
  find_hidden: later('숨은 그림 찾기'),
  path_tiles: later('길 타일 잇기'),
  fill_pieces: later('조각 채우기'),
  slide_blocks: later('밀어서 길 열기'),
  stack: later('쌓기'),
  pull_blocks: later('뽑기'),
  sort_coop: later('색깔 나누기 협동'),
  ladder: later('사다리타기'),
  maze_trace: later('손가락 미로'),
  sequence: later('순서 따라 하기'),
  shadow_pick: later('그림자 맞추기'),
  size_toggle: later('크기 조절'),
  decorate: later('꾸미기'),

  // ── 대체 사슬 끝에 오는 장비 없는 조작 ──
  // tilt_roll이 센서가 없을 때 안에서 바로 바꾸는 끌어 굴리기 (따로 쓰지 않음, v0.18)
  drag_roll: later('끌어 굴리기 (기울여 굴리기 안에서)'),
  arrow_buttons: later('화면 양옆 큰 화살표 버튼'),
  three_step_handle: later('화면의 큰 3단 손잡이'),
  boogi_says: later('부기가 대신 외치기'),
  screen_tap: later('화면 탭'),
  expression_cards: later('표정 카드 3장 중 고르기'),
};

/** 대체 사슬을 따라가며 지금 엔진에서 쓸 수 있는 첫 조작 (게임이 장비를 못 쓸 때 부른다) */
export function firstReadyFallback(type: string): string | undefined {
  for (const next of INTERACTIONS[type]?.fallback ?? []) {
    if (INTERACTIONS[next]?.ready) return next;
  }
  return undefined;
}
