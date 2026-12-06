/**
 * 엔진이 장면과 상관없이 늘 쓰는 공용 자산·대사 (장면 내용이 아니라 엔진의 일부).
 * check-content는 이것들이 실제로 있는지 검사하고(D1·D2),
 * "엔진 코드에 장면 ID가 박혀 있지 않은지(H2)" 검사에서는 예외로 둔다.
 */

/** 공용 그림: 주인공, 부기, 뚝딱 냄비 (임시는 도형) */
export const REQUIRED_ASSETS = [
  'char_hero',
  'char_boogi',
  'ui_pot',
  // 지도 (PR5): 자물쇠, 찾은 방법 도장(빈 칸·정답·숨은 정답), 처음으로 버튼
  'ui_lock',
  'ui_stamp_slot',
  'ui_stamp',
  'ui_stamp_hidden',
  'ui_btn_home',
  // 지도: 이야기(프롤로그) 다시 보기 버튼 (PR-A2)
  'ui_btn_story',
  // 그림 3차: 시작 화면(서재·제목 리본·시작), 끝 화면(종이·다시 하기·지도로), 장면(다시 듣기·가방 칸),
  // 숫자 카드, 그리기 시범 손
  'ui_library_bg',
  'ui_title_ribbon',
  'ui_btn_play',
  'ui_page_bg',
  'ui_btn_replay',
  'ui_btn_map',
  'ui_btn_listen',
  'ui_bag_slot',
  'ui_card',
  'ui_hand_point',
] as const;

/**
 * 엔진 효과음 (설계안 8절). 프로토타입은 임시 합성 소리(npm run make-sfx, 11단계).
 * 정답·엉뚱한 답 소리는 장면 데이터의 sfx 큐가 내고, 엔진은 손짓에 붙는 소리만 낸다.
 */
export const ENGINE_SFX = {
  /** 도구·카드·숫자 돌 고르기, 냄비에 넣기, 연타 */
  tap: 'sfx_ui_tap_01',
  /** 냄비에서 안 맞는 두 도구가 "퐁" */
  pong: 'sfx_silly_pong_01',
  /** 안 이어진 선이 "툭" 떨어지며 가루가 될 때 (기획안 4장) */
  drawDrop: 'sfx_silly_plop_01',
  /** 카드 맞춤·연타 성공·미션 맞힘 */
  win: 'sfx_magic_sparkle_01',
  /** 화면 전환 책장 넘기기 (기획안 v0.19) */
  page: 'sfx_ui_page_01',
} as const;

/** 공용 대사 (content/lines/common.csv). 장면 JSON에서는 바꿀 수 없는 엔진 반응. */
export const COMMON_LINES = {
  /** 힌트 3단계: 도구만 반짝, 이름은 안 말함 (형 결정 1) */
  hint3: 'vo_common_hint_3',
  /** 맨손으로 두 번째부터: 부기가 가방을 가리킴 (기획안 4장) */
  bag: 'vo_common_bag',
  /** 같은 장난 3번 넘게: 부기가 웃으며 문제 쪽을 가리킴 (기획안 5장) */
  prankEnough: 'vo_common_prank_enough',
  /** 3분이 지나면 도구를 좁혀 줌 (기획안 5장) */
  together: 'vo_common_together',
  /** 좁힌 뒤 흐린 도구를 처음 눌렀을 때 한 번 (형 결정 2026-12-03) */
  narrowTap: 'vo_common_narrow_tap',
  /** 냄비에 안 맞는 두 도구 (기획안 4장 "퐁") */
  potPong: 'vo_common_pot_pong',
  /** 숨은 도구를 찾았을 때 */
  pickup: 'vo_common_pickup',
  /** 지도: 아직 만들지 않은 장소를 누름 (형 결정 PR5) */
  mapDrawing: 'vo_common_map_drawing',
  /** 지도: 순서대로 열기에서 잠긴 장소를 누름 (기획안 4장) */
  mapLocked: 'vo_common_map_locked',
  /** 지도: 처음 볼 때 → 고르기 (PR-A2) */
  mapFirst: 'vo_common_map_first',
  mapPick: 'vo_common_map_pick',
  /** 지도: 장소를 처음 깨고 돌아옴 — 첫 장소 / 두 번째부터 (성이 깨어남) */
  mapWake1: 'vo_common_map_wake_1',
  mapWake2: 'vo_common_map_wake_2',
  /** 지도: 다시 들어옴 (시작 화면에서) */
  mapBack: 'vo_common_map_back',
  /** 숫자 카드가 안 맞을 때: 부기가 같이 셈 (기획안 4장 "틀려도 진행") */
  cardsHelp: 'vo_common_cards_help',
  /** 연타 게이지를 못 채웠을 때: 부기가 같이 두드림 (기획안 4장) */
  mashHelp: 'vo_common_mash_help',
  /** 그림 버튼을 누르면 부기가 알려 줌 (그림 3차): 다시 하기 / 지도로 */
  btnReplay: 'vo_common_btn_replay',
  btnMap: 'vo_common_btn_map',
  /** 미션 같이 세기 시작 — 뒤에 숫자 조각을 하나씩 (기획안 v0.13) */
  countStart: 'vo_common_count_start',
  /** 가방 시범 시작·끝 (기획안 v0.15, 처음 들어간 장면에서 한 번) */
  demoWatch: 'vo_common_demo_watch',
  demoTurn: 'vo_common_demo_turn',
  /** 합치기 시범 시작·끝 (정답 아닌 짝이 "퐁") */
  combineTip: 'vo_common_combine_tip',
  combineTry: 'vo_common_combine_try',
  /** 8초 조작 힌트: 손가락이 가방을 톡톡 */
  nudgeBag: 'vo_common_nudge_bag',
} as const;

/**
 * 장면 중 부기를 두 번째부터 누르면 돌려 쓰는 대사 (기획안 v0.15 — 처음 누르면 끝 그림).
 * 바로 전 것은 빼고 고른다. 장난처럼 5순위 (다른 대사 중이면 들썩만)
 */
export const BOOGI_TAP_LINES = [
  'vo_common_boogi_tap_1',
  'vo_common_boogi_tap_2',
  'vo_common_boogi_tap_3',
  'vo_common_boogi_tap_4',
] as const;

/** 같이 세기 숫자 조각 대사 ID: 1 → vo_num_1 (대사표 공용 파일, 설계안 6-5절) */
export function numberPiece(n: number): string {
  return `vo_num_${n}`;
}
