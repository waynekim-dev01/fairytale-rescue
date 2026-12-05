/** 화면 색 (숫자 설정값이 아니라 그림 색이라 config 밖에 둔다) */
export const theme = {
  font: 'sans-serif',
  paper: 0xe9e5dc,
  ink: '#4a4640',
  inkSoft: '#7a756c',
  inkFaint: '#9a958c',
  panel: 0xf6f1e6,
  panelLine: 0xb8ad98,
  slot: 0xffffff,
  button: 0xffd97a,
  buttonLine: 0xb08a2a,
  labelText: '#3a3630',
  labelStroke: '#ffffff',
  /** 마법 붓 선 (색 빠진 세상에서도 보이게) */
  brush: 0x6a4bc4,
  /** 무지개 다리 띠 (바깥 → 안) */
  rainbow: [0xff5a5a, 0xffa23a, 0xffe14a, 0x6fdc6f, 0x5ab4ff, 0xa77bff],
  /** 힌트 3단계 가방 칸 반짝임 */
  glow: 0xffc83a,
  /** 학습 미션 숫자 돌 */
  stone: 0xdfe8f0,
  stoneLine: 0x7d8fa3,
  /** 연타 게이지 채움 / 성공 기준 눈금 */
  gauge: 0xff8a3d,
  gaugeMark: 0x4a4640,
  /** 그리기 받침 표시 (임시 그림 라벨을 켰을 때만) */
  anchor: 0x6a4bc4,
  /** 이야기: 어두운 서재 덮개 / 마녀 그림자 / 책을 열 때 빛 (PR-A2) */
  night: 0x141024,
  shadow: 0x2b2238,
  glowLight: 0xfff3c4,
  lampLight: 0xffc46b,
  /** 고르기 미션 자물쇠 판(쇠)과 구멍 (v0.18 1-1) */
  lockPlate: 0x6b5a48,
  lockRim: 0x3e3226,
  lockHole: 0x1a140e,
} as const;
