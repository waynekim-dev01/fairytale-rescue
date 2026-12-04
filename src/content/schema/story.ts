import { z } from 'zod';
import { MotionCue } from '../../cues/catalog';
import { PARTICLE_KINDS } from '../../motion/catalog';
import { AssetId, Id, LineRef, MotionSpec, Pos } from './common';

/**
 * 이야기 JSON (설계안 6-7절, PR-A2 — 프롤로그). 놀이 장면이 아니라 보여 주는 이야기:
 * 가방·냄비·주인공·정답이 없고, 아래 단어(cue)를 차례로 실행한다. 대사는 끝날 때까지 기다린다.
 * 숫자 설정값(어둠 진하기, 빛 시간, 들썩 간격 …)은 config story에 있다.
 */
export const StoryObject = z.strictObject({
  id: Id,
  img: AssetId,
  x: z.number(),
  y: z.number(),
  w: z.number().positive(),
  h: z.number().positive(),
  /** 처음엔 숨김 (show·pass로 나타남) */
  hidden: z.literal(true).optional(),
  /** 검게 칠해 그림자로 (마녀 그림을 새로 그리지 않음) */
  silhouette: z.literal(true).optional(),
  /** 어둠 덮개 위에 놓여 밝게 보임 (어두운 서재의 닫힌 책) */
  above_dark: z.literal(true).optional(),
  alive: MotionSpec.optional(),
});

export type StoryObject = z.infer<typeof StoryObject>;

/** with_next: 이 칸이 끝나길 기다리지 않고 다음 칸을 바로 시작 (예: 그림자가 지나가는 동안 대사) */
const withNext = { with_next: z.literal(true).optional() };

export const StoryCue = z.union([
  MotionCue,
  z.discriminatedUnion('do', [
    z.strictObject({ do: z.literal('say'), id: LineRef, ...withNext }),
    z.strictObject({ do: z.literal('wait'), len: z.enum(['short', 'mid', 'long']) }),
    z.strictObject({ do: z.literal('dark'), on: z.boolean() }),
    z.strictObject({ do: z.literal('fly_in'), from: Pos, ...withNext }),
    z.strictObject({ do: z.literal('tap'), obj: Id }),
    z.strictObject({ do: z.literal('open'), obj: Id }),
    z.strictObject({ do: z.literal('pass'), obj: Id, to: Pos, ...withNext }),
    z.strictObject({ do: z.literal('show'), obj: Id, ...withNext }),
    z.strictObject({ do: z.literal('hide'), obj: Id, ...withNext }),
    z.strictObject({ do: z.literal('sfx'), id: AssetId }),
    z.strictObject({
      do: z.literal('particles'),
      kind: z.enum(PARTICLE_KINDS),
      at: Id.optional(),
      amount: z.enum(['few', 'some', 'many']),
    }),
  ]),
]);
export type StoryCue = z.infer<typeof StoryCue>;

export const StorySchema = z.strictObject({
  id: Id,
  chapter: z.string().regex(/^ch\d{2}$/),
  title: z.string().min(1),
  background: AssetId,
  /** 부기가 서 있을 자리 (fly_in으로 날아오는 곳) */
  boogi: Pos,
  objects: z.array(StoryObject),
  flow: z.array(StoryCue).min(1),
});
export type Story = z.infer<typeof StorySchema>;
