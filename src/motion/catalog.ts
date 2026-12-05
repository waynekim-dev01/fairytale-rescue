/**
 * 움직임 프리셋 설명표 (Phaser 없음 — 게임과 check-content가 같이 읽는다). 설계안 9절.
 *
 * - ready: 엔진에 구현돼서 장면 JSON에서 쓸 수 있는지. false는 이름만 예약.
 * - params: 조절값 이름과 허용 범위 [최소, 최대]. 기본값은 config/game.json5 의 presets.
 * - strength: "얼마나 크게 움직이나"를 비교할 때 쓰는 조절값 (정답만 튀는지 검사, 11절 G3).
 * - flashes: 밝기가 바뀌는 프리셋이면 true → 초당 3번 넘게 번쩍이면 안 됨 (11절 G2).
 */
export interface PresetInfo {
  title: string;
  ready: boolean;
  params: Record<string, readonly [number, number]>;
  strength?: string;
  flashes?: boolean;
}

export const PRESETS: Record<string, PresetInfo> = {
  squash: {
    title: '말랑',
    ready: true,
    params: { amount: [0, 0.5], dur_sec: [0.05, 2] },
    strength: 'amount',
  },
  bob: {
    title: '둥실',
    ready: true,
    params: { amp_px: [0, 80], period_sec: [0.5, 12] },
    strength: 'amp_px',
  },
  breathe: {
    title: '숨쉬기',
    ready: true,
    params: { scale: [0, 0.1], period_sec: [0.5, 12] },
    strength: 'scale',
  },
  sway: {
    title: '흔들',
    ready: true,
    params: { deg: [0, 20], period_sec: [0.5, 12] },
    strength: 'deg',
  },
  pop: {
    title: '팝',
    ready: true,
    params: { overshoot: [1, 1.6], dur_sec: [0.05, 2] },
    strength: 'overshoot',
  },
  // 기획안 v0.15 "엉뚱함은 한 걸음 + 말로만 X": 쑥 커졌다 돌아오기, 부르르 떨기
  // v0.18: 0.2까지 — 작아졌다 돌아오기도 (1-1 "문지기가 콩알만 해졌다가 돌아옴")
  grow: {
    title: '쑥',
    ready: true,
    params: { scale: [0.2, 1.5], hold_sec: [0, 6], dur_sec: [0.05, 2] },
    strength: 'scale',
  },
  wiggle: {
    title: '부르르',
    ready: true,
    params: { amp_px: [0, 30], dur_sec: [0.1, 3] },
    strength: 'amp_px',
  },
  // v0.18 1-1: 폴짝 뛰어도 안 닿는 열쇠, 깜짝 놀라 깡충 뛰는 문지기
  hop: {
    title: '깡충',
    ready: true,
    params: { height_px: [0, 300], dur_sec: [0.1, 2] },
    strength: 'height_px',
  },
  // v0.18 1-3: 빙글 돌기 (물레 바퀴·바큇살 그림자·데굴 실뭉치). 그림 가운데가 축. 밝기는 안 바뀜
  spin: {
    title: '빙글',
    ready: true,
    params: { period_sec: [0.3, 12], turns: [0.25, 10] },
    strength: 'turns',
  },
  // 이름만 예약 (기획안 9장 기본 프리셋 나머지)
  blink: { title: '깜빡', ready: false, params: { period_sec: [0.34, 10] }, flashes: true },
  talk: { title: '말하기', ready: false, params: {} },
  flutter: { title: '날갯짓', ready: false, params: {} },
};

/** 파티클 종류 (기획안 9장). 그림은 assets/img/common/fx_<종류>_01.webp */
export const PARTICLE_KINDS = [
  'sparkle',
  'petal',
  'droplet',
  'smoke',
  'feather',
  'note',
  // 1-4 얼음사탕 정답 — 불 대신 눈송이 (그림 2차, 형 결정 2026-12-04)
  'snowflake',
] as const;
export type ParticleKind = (typeof PARTICLE_KINDS)[number];

export function particleAssetId(kind: ParticleKind): string {
  return `fx_${kind}_01`;
}
