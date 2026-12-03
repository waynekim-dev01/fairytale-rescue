import { z } from 'zod';

/**
 * 조작 방식 설명표 (Phaser 없음 — 게임과 check-content가 같이 읽는다). 설계안 4절.
 *
 * - ready: 엔진에 구현돼서 장면 JSON에서 쓸 수 있는지. false는 이름과 원칙만 예약.
 * - needs: 마이크·기울기 같은 장비가 필요한지. 필요하면 fallback(대체 조작)이 꼭 있어야 한다 (11절 A7).
 * - variants: 같은 조작을 한 챕터에서 두 번 쓸 때 두 번째는 다른 변형이어야 한다 (형 결정 6).
 * - params: 장면 JSON에 적는 "내용" 칸 (카드 숫자 등). 판정 숫자는 여기 없고 config에 있다.
 * - basic: tool_use처럼 거의 모든 장면에 깔리는 기본 조작 → 겹침 규칙의 예외.
 */
export interface InteractionInfo {
  title: string;
  ready: boolean;
  needs: 'none' | 'mic' | 'tilt';
  fallback?: string;
  variants: readonly string[];
  params: z.ZodType;
  basic?: boolean;
}

const none = z.strictObject({});

const NumberCardsParams = z
  .strictObject({
    cards: z.array(z.number().int().min(1).max(9)).min(3),
    pick: z.number().int().min(2),
    target_sum: z.number().int().min(2).optional(),
  })
  .superRefine((p, ctx) => {
    if (p.pick > p.cards.length) {
      ctx.addIssue({ code: 'custom', message: 'pick이 카드 수보다 많아요' });
    }
  });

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
    variants: ['bridge', 'ladder'],
    params: none,
  },
  tap_mash: {
    title: '연타',
    ready: true,
    needs: 'none',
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
  // ── 나중 (기획안 4장 판정표) — 이름·장비·대체 조작만 예약 ──
  draw_free: { title: '자유 그리기', ready: false, needs: 'none', variants: [], params: none },
  tilt: {
    title: '기울이기',
    ready: false,
    needs: 'tilt',
    fallback: '화면 양옆 큰 화살표 버튼',
    variants: [],
    params: none,
  },
  rhythm_tap: { title: '리듬 탭', ready: false, needs: 'none', variants: [], params: none },
  timing_tap: { title: '타이밍 탭', ready: false, needs: 'none', variants: [], params: none },
  blow: {
    title: '불기',
    ready: false,
    needs: 'mic',
    fallback: 'rub (문지르기)',
    variants: [],
    params: none,
  },
  voice_level: {
    title: '목소리 크기',
    ready: false,
    needs: 'mic',
    fallback: '화면의 큰 3단 손잡이',
    variants: [],
    params: none,
  },
  spell: {
    title: '주문 외치기',
    ready: false,
    needs: 'mic',
    fallback: '부기가 대신 외침',
    variants: [],
    params: none,
  },
  sound_draw: {
    title: '소리로 그리기',
    ready: false,
    needs: 'mic',
    fallback: '화면 탭',
    variants: [],
    params: none,
  },
  listen_pick: {
    title: '소리 듣고 고르기',
    ready: false,
    needs: 'none',
    variants: [],
    params: none,
  },
  rub: { title: '문지르기', ready: false, needs: 'none', variants: [], params: none },
  memory_flip: { title: '기억 찾기', ready: false, needs: 'none', variants: [], params: none },
  find_hidden: { title: '숨은 그림 찾기', ready: false, needs: 'none', variants: [], params: none },
  path_tiles: { title: '길 타일 잇기', ready: false, needs: 'none', variants: [], params: none },
  fill_pieces: { title: '조각 채우기', ready: false, needs: 'none', variants: [], params: none },
  slide_blocks: {
    title: '밀어서 길 열기',
    ready: false,
    needs: 'none',
    variants: [],
    params: none,
  },
  stack: { title: '쌓기', ready: false, needs: 'none', variants: [], params: none },
  pull_blocks: { title: '뽑기', ready: false, needs: 'none', variants: [], params: none },
  sort_coop: { title: '색깔 나누기 협동', ready: false, needs: 'none', variants: [], params: none },
  ladder: { title: '사다리타기', ready: false, needs: 'none', variants: [], params: none },
  maze_trace: { title: '손가락 미로', ready: false, needs: 'none', variants: [], params: none },
  sequence: { title: '순서 따라 하기', ready: false, needs: 'none', variants: [], params: none },
  shadow_pick: { title: '그림자 맞추기', ready: false, needs: 'none', variants: [], params: none },
  size_toggle: { title: '크기 조절', ready: false, needs: 'none', variants: [], params: none },
  decorate: { title: '꾸미기', ready: false, needs: 'none', variants: [], params: none },
};
