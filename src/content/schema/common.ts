import { z } from 'zod';

/** 장면 안에서 쓰는 이름(ID): 소문자 영어·숫자·밑줄 */
export const Id = z.string().regex(/^[a-z][a-z0-9_]*$/, '소문자 영어·숫자·밑줄(_)만 써 주세요');

/** 자산 ID = 파일 이름에서 확장자를 뺀 것 (assets-plan 3절) */
export const AssetId = Id;

/** 대사 ID (대사표의 "대사 ID"). 끝의 _01 같은 변형 번호는 빼고 불러도 된다. */
export const LineRef = z.string().regex(/^vo_[a-z0-9_]+$/, '대사 ID는 vo_ 로 시작해요');

export const Pos = z.strictObject({ x: z.number(), y: z.number() });

/** 정답 유형 13개 (기획안 6장 해결 방식 다양성 규칙) */
export const ANSWER_TYPES = [
  '자연',
  '소리',
  '빛',
  '음식',
  '만들기',
  '그리기',
  '동물 친구',
  '마음',
  '몸 동작',
  '크기·변신',
  '꾀',
  '장치',
  '웃기기',
] as const;
export const AnswerType = z.enum(ANSWER_TYPES);

/** 도구 종류 — 안 맞는 조합일 때 나오는 공통 반응을 고르는 데 쓴다 (기획안 4장) */
export const TOOL_KINDS = ['food', 'water', 'wind', 'care', 'sound', 'light', 'tool'] as const;
export const ToolKind = z.enum(TOOL_KINDS);

/** 챕터 리듬 단계 (기획안 5장) */
export const BEATS = ['intro', 'explore', 'crisis', 'battle', 'celebrate'] as const;

/** 조절값 칸은 숫자만 (preset·do·obj 같은 이름 칸 빼고) */
export function numericParams(names: readonly string[]) {
  return (value: Record<string, unknown>, ctx: z.RefinementCtx) => {
    for (const [k, v] of Object.entries(value)) {
      if (!names.includes(k) && typeof v !== 'number') {
        ctx.addIssue({ code: 'custom', path: [k], message: `조절값 "${k}"는 숫자여야 해요` });
      }
    }
  };
}

/** 움직임 지정: 프리셋 이름 + 조절값(숫자). 이름과 값의 범위는 motion/catalog가 검사한다. */
export const MotionSpec = z
  .object({ preset: z.string() })
  .catchall(z.union([z.number(), z.string()]))
  .superRefine(numericParams(['preset']));
export type MotionSpec = z.infer<typeof MotionSpec>;
