/**
 * 대사표(content/lines/*.csv)와 라이선스 장부(assets/LICENSES.csv)의 칸 약속.
 */

/** 대사표 열 — assets-plan 5-2절 그대로 8개 (형 결정: 열을 더하지 않는다) */
export const LINE_COLUMNS = [
  '대사 ID',
  '장면',
  '상황',
  '대사',
  '자막',
  '감정',
  '속도',
  '메모',
] as const;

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
]);

/** 물음표로 끝나면 좋은 상황 (기획안 3장 "문제와 힌트는 질문으로 끝낸다") */
export const QUESTION_SITUATIONS = new Set(['문제', '힌트1', '힌트2']);

/** 아이 이름이 들어갈 자리 표시 */
export const NAME_SLOT = '{이름}';

export interface LineRow {
  id: string;
  scene: string;
  situation: string;
  text: string;
  subtitle: string;
  emotion: string;
  speed: string;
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

/** 띄어쓰기를 뺀 글자 수 (자막 "10자 안팎" 검사에 씀). 이름 자리는 3글자로 셈. */
export function visibleLength(text: string): number {
  return text.replaceAll(NAME_SLOT, '○○○').replace(/\s/g, '').length;
}
