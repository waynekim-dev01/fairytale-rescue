/**
 * 숫자 카드 판정 (기획안 4장 number_cards, 6장 1-4 "이어지는 숫자 세 장"). Phaser 없음.
 * - run: 고른 카드가 이어지는 숫자 (예: 3-4-5)
 * - sum: 고른 카드의 합이 target_sum (예: 2 + 3 = 5)
 * 정답 조합은 여러 개다. 틀려도 진행되고, 부기가 맞는 조합을 같이 찾아 준다.
 */
export type CardVariant = 'run' | 'sum' | 'match';

export function isValidPick(
  values: number[],
  variant: CardVariant,
  pick: number,
  targetSum?: number,
): boolean {
  if (values.length !== pick) return false;
  if (variant === 'sum') return values.reduce((s, v) => s + v, 0) === targetSum;
  if (variant === 'match') return values.every((v) => v === values[0]);
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.every((v, i) => i === 0 || v === (sorted[i - 1] ?? 0) + 1);
}

/** 맞는 조합 하나의 카드 자리(index)들 (부기가 도와줄 때). 없으면 undefined */
export function findValidPick(
  cards: number[],
  variant: CardVariant,
  pick: number,
  targetSum?: number,
): number[] | undefined {
  const n = cards.length;
  const idx: number[] = [];
  const walk = (start: number): number[] | undefined => {
    if (idx.length === pick) {
      return isValidPick(
        idx.map((i) => cards[i] ?? 0),
        variant,
        pick,
        targetSum,
      )
        ? [...idx]
        : undefined;
    }
    for (let i = start; i < n; i++) {
      idx.push(i);
      const found = walk(i + 1);
      idx.pop();
      if (found) return found;
    }
    return undefined;
  };
  return walk(0);
}
