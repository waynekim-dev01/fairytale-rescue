import { z } from 'zod';
import { AssetId, Id, LineRef, numericParams, Pos } from '../content/schema/common';
import { PARTICLE_KINDS } from '../motion/catalog';

/**
 * 연출 큐(cue) 단어장 — 연출은 이 단어들을 차례로 적은 목록이다 (설계안 6-2절).
 * 새 단어가 필요할 때만 엔진에 추가한다.
 *
 * 물체를 가리키는 칸(obj, to, at)에는 장면 물체 ID를 쓴다.
 * 공통 반응(content/common/fallbacks.json)에서는 "$target"(누른 대상)도 쓸 수 있다.
 */
export const ObjRef = z.union([Id, z.literal('$target')]);

/** 움직임 큐: 프리셋 이름 + 조절값 숫자만 허용 */
export const MotionCue = z
  .object({ do: z.literal('motion'), obj: ObjRef, preset: z.string() })
  .catchall(z.union([z.number(), z.string()]))
  .superRefine(numericParams(['do', 'obj', 'preset']));

export const Cue = z.union([
  MotionCue,
  z.discriminatedUnion('do', [
    z.strictObject({ do: z.literal('move_hero'), to: ObjRef }),
    z.strictObject({ do: z.literal('swap'), obj: ObjRef, img: AssetId }),
    z.strictObject({ do: z.literal('show'), obj: ObjRef, preset: z.string().optional() }),
    z.strictObject({ do: z.literal('hide'), obj: ObjRef }),
    z.strictObject({
      do: z.literal('particles'),
      kind: z.enum(PARTICLE_KINDS),
      at: ObjRef.optional(),
      amount: z.enum(['few', 'some', 'many']),
    }),
    z.strictObject({ do: z.literal('line'), id: LineRef }),
    z.strictObject({ do: z.literal('sfx'), id: AssetId }),
    z.strictObject({ do: z.literal('wait'), len: z.enum(['short', 'mid', 'long']) }),
    z.strictObject({ do: z.literal('shake'), size: z.enum(['small']) }),
    z.strictObject({ do: z.literal('revive'), obj: ObjRef.optional() }),
    z.strictObject({ do: z.literal('style_drawing'), style: z.enum(['rainbow']) }),
    z.strictObject({ do: z.literal('give_tool'), tool: Id }),
    z.strictObject({ do: z.literal('take_tool'), tool: Id }),
    // 그리기 시범: 가리키는 손이 path를 따라 선을 그어 보이고 사라짐 (그림 3차). 정답 자리는 피해서
    z.strictObject({ do: z.literal('hand_draw'), path: z.array(Pos).min(2) }),
  ]),
]);
export type Cue = z.infer<typeof Cue>;

export const CUE_NAMES = [
  'motion',
  'move_hero',
  'swap',
  'show',
  'hide',
  'particles',
  'line',
  'sfx',
  'wait',
  'shake',
  'revive',
  'style_drawing',
  'give_tool',
  'take_tool',
  'hand_draw',
] as const;
