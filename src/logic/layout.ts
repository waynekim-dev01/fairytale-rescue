/**
 * 화면 배치 계산 (Phaser 없음 — 시험할 수 있게). 모든 숫자는 2560×1600 기준.
 */

/** 그림을 상자(w×h) 안에 비율을 지켜 맞출 때의 배율 */
export function fitScale(texW: number, texH: number, boxW: number, boxH: number): number {
  if (texW <= 0 || texH <= 0) return 1;
  return Math.min(boxW / texW, boxH / texH);
}

/**
 * 터치 영역: 보이는 크기 × hitScale, 그래도 minPx보다 작으면 minPx.
 * 결과는 그림 원래 크기 기준(배율을 나눈 값)이라 Phaser setInteractive에 바로 쓴다.
 */
export function hitRect(
  texW: number,
  texH: number,
  scale: number,
  hitScale: number,
  minPx: number,
): { x: number; y: number; w: number; h: number } {
  const shownW = texW * scale;
  const shownH = texH * scale;
  const w = Math.max(shownW * hitScale, minPx) / scale;
  const h = Math.max(shownH * hitScale, minPx) / scale;
  return { x: (texW - w) / 2, y: (texH - h) / 2, w, h };
}

/** 가방 띠의 x 범위 (side: 오른쪽/왼쪽) */
export function bagStrip(
  side: 'right' | 'left',
  widthPx: number,
  screenW: number,
): { x0: number; x1: number; cx: number } {
  const x0 = side === 'right' ? screenW - widthPx : 0;
  return { x0, x1: x0 + widthPx, cx: x0 + widthPx / 2 };
}

/** 무대(가방 띠를 뺀 장면 자리)의 x 범위 */
export function stageSpan(
  side: 'right' | 'left',
  bagWidthPx: number,
  screenW: number,
): { x0: number; x1: number; cx: number } {
  const x0 = side === 'left' ? bagWidthPx : 0;
  const x1 = side === 'left' ? screenW : screenW - bagWidthPx;
  return { x0, x1, cx: (x0 + x1) / 2 };
}

/** 가방 칸의 가운데 y 좌표들 (위에서부터) */
export function bagSlotYs(slots: number, iconPx: number, gapPx: number, top: number): number[] {
  return Array.from({ length: slots }, (_, i) => top + iconPx / 2 + i * (iconPx + gapPx));
}

/** 시작 화면 카드 배치: 가로로 n개, 화면 가운데 정렬 */
export function cardXs(n: number, cardW: number, gap: number, screenW: number): number[] {
  const total = n * cardW + (n - 1) * gap;
  const left = (screenW - total) / 2 + cardW / 2;
  return Array.from({ length: n }, (_, i) => left + i * (cardW + gap));
}
