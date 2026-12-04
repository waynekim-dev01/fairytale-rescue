/**
 * 대사표(content/lines/*.csv)와 라이선스 장부(assets/LICENSES.csv)의 칸 약속.
 */

/**
 * 대사표 열 10개 — assets-plan 5-2절 8개 + 화자·녹음 순위 (형 결정 2026-12-04, 설계안 6-5절).
 * 게임은 녹음 순위를 읽지 않는다(녹음할 때 순서).
 */
export const LINE_COLUMNS = [
  '대사 ID',
  '장면',
  '상황',
  '화자',
  '대사',
  '자막',
  '감정',
  '속도',
  '녹음 순위',
  '메모',
] as const;

/** 녹음 순위 칸에 쓸 수 있는 값 */
export const RECORD_PRIORITIES = ['1', '2', '3', '녹음 안 함'] as const;

/** 공용 파일(common.csv)의 장면 칸 값 */
export const COMMON_SCENE_LABELS = ['공용', '지도', '숫자 조각'] as const;

/** 같이 세기용 숫자 조각 대사 ID (엔진이 vo_num_1, vo_num_2 …로 부른다) */
export const NUMBER_PIECE = /^vo_num_(\d+)$/;

/** 상황 칸의 괄호 꼬리를 뗀 값: "마무리(다음: 1-3)" → "마무리" */
export function situationBase(situation: string): string {
  return situation.replace(/\s*\(.*\)\s*$/, '');
}

/**
 * 상황 칸에 쓸 수 있는 값.
 * assets-plan 5-2 목록(시작·힌트1~3·정답·숨은 정답·엉뚱·장난·주문)에
 * 기획안 6장 대사표에 나오는 상황을 더했다. 열은 그대로이고 값의 목록만 정한 것.
 */
export const LINE_SITUATIONS = [
  '시작',
  '문제',
  '둘러보기',
  '시범',
  '힌트1',
  '힌트2',
  '힌트3',
  '정답',
  '숨은 정답',
  '엉뚱',
  '맨손',
  '장난',
  '줍기',
  '조합',
  '공통 반응',
  '주문',
  '미션',
  '미션 정답',
  '미션 다시',
  '칭찬',
  '이름',
  '마무리',
  // 엔진 반응·도움 (PR3~PR5)
  '좁히기',
  '숫자 카드',
  '연타',
  '다시 하기',
  '세기',
  '막음',
  // 지도 (PR5, 대사표 v2)
  '처음',
  '고르기',
  '성이 깨어남',
  '다시 옴',
  '그리는 중',
  '잠김',
  // 이야기·다시 하기 (대사표 v2, design/story-ch01.md)
  '책 누르기',
  '책이 열림',
  '마녀 그림자',
  '목표',
  '지도로',
  '마녀 흔적',
  '마녀 마음',
  '초대장',
  '마녀 누르기',
  '부기 누르기',
  '깜짝 손님',
  '방법별 끝',
  '남은 방법',
  '도장',
  '엉뚱 도감',
  // 그림 버튼 (그림 3차)
  '버튼',
  // 플레이테스트 0차 고침 (기획안 v0.15): 다시 할 때 "뭘로 해 볼까?", 8초 조작 힌트, 정답 단서
  '아이 차례',
  '조작 힌트',
  '단서',
  // 1-5 이후 (대사표 v2)
  '꿈 꾸미기',
  '영어 듣기',
  '결말',
] as const;

/** 정답 도구 이름을 말하면 안 되는 상황 (CLAUDE.md, 형 결정 1) */
export const NO_TOOL_NAME_SITUATIONS = new Set([
  '시작',
  '문제',
  '둘러보기',
  '시범',
  '힌트1',
  '힌트2',
  '힌트3',
  // v0.15: 목표(끝 그림)·조작 힌트·아이 차례도 정답을 말하지 않는다 (목표와 조작법만)
  '목표',
  '조작 힌트',
  '아이 차례',
]);

/** 물음표로 끝나면 좋은 상황 (기획안 3장 "문제와 힌트는 질문으로 끝낸다") */
export const QUESTION_SITUATIONS = new Set(['문제', '힌트1', '힌트2']);

/** 아이 이름이 들어갈 자리 표시 */
export const NAME_SLOT = '{이름}';

export interface LineRow {
  id: string;
  scene: string;
  situation: string;
  /** 화자: 부기·마녀·공주 (config voice.speakers) */
  speaker: string;
  text: string;
  subtitle: string;
  emotion: string;
  speed: string;
  /** 녹음 순위 (게임은 안 씀) */
  priority: string;
  memo: string;
  file: string;
  line: number;
}

/** 라이선스 장부 열 — assets-plan 8절 그대로 10개 */
export const LICENSE_COLUMNS = [
  '파일',
  '종류',
  '출처 URL',
  '만든 이',
  '라이선스',
  '수정 허용',
  'AI 입력 허용',
  '표기 의무',
  '확인일',
  '메모',
] as const;

/** 비어 있으면 안 되는 장부 칸 (설계안 11절 C3) */
export const LICENSE_REQUIRED = [
  '파일',
  '종류',
  '출처 URL',
  '만든 이',
  '라이선스',
  '확인일',
] as const;

/** 띄어쓰기를 뺀 글자 수 (대사 길이 검사·자막 표시 시간 어림에 씀). 이름 자리는 3글자로 셈. */
export function visibleLength(text: string): number {
  return text.replaceAll(NAME_SLOT, '○○○').replace(/\s/g, '').length;
}

/** 자막에서 반 칸으로 세는 글자: 영어 알파벳·숫자·영어 문장부호 , ! ? . ' (형 결정 2026-12-04) */
const HALF_WIDTH = /[A-Za-z0-9,!?.']/;

/**
 * 자막 글자 수 (설계안 6-5절, 검사 E2): 띄어쓰기는 빼고, 영어 알파벳·숫자·영어 문장부호는 0.5자,
 * 한글과 한글 문장부호(… ~ 등)는 1자, 이름 자리는 3자.
 * 예: "Wake up, castle!" = 7, "노란 실! Yellow!" = 7, "Shuffle, shuffle, smile!" = 11
 */
export function subtitleLength(text: string): number {
  let n = 0;
  for (const ch of text.replaceAll(NAME_SLOT, '○○○').replace(/\s/g, '')) {
    n += HALF_WIDTH.test(ch) ? 0.5 : 1;
  }
  return n;
}
