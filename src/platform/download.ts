/**
 * 파일 내려받기 (형 메뉴 "기록 내려받기"). 인터넷 없이 기기 안에서만 만든다.
 * 안드로이드 크롬에서는 "내 파일 → 다운로드"에 생긴다 [추정, 확인필요 — 설계안 16-3 #3].
 */
export function downloadJson(fileName: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
