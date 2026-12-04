/**
 * 출처 표시 (README.md "출처" 단락과 똑같이 — 시험 tests/unit/credits.test.ts가 같은지 확인).
 * 타입캐스트 무료 플랜은 출처 표시가 필수다 (형 결정 2026-12-04). 시작 화면 아래에 작게, 링크 없이 글자만.
 * 주소는 글자일 뿐 접속하지 않는다 (scripts/check-offline.ts 허용 목록).
 */
export const VOICE_CREDIT = [
  '이 콘텐츠는 인공지능 가상 연기자 서비스, 타입캐스트를 활용하여 제작되었습니다.',
  '출연: 호빈(부기), 머루(마녀) · https://typecast.ai/',
] as const;
