import { defineConfig } from '@playwright/test';

/**
 * 브라우저 시험 (설계안 12절): 크롬을 띄워 두 장면을 정답 3·숨은 1·엉뚱 4 경로로 끝까지 진행하고,
 * 화면 크기 세 가지에서 16:10이 지켜지는지, 바깥 주소 요청이 0건인지 본다.
 * 시험 빌드(`npm run build:test`, 배포 빌드엔 없는 `window.__ftr` 손잡이)로 돈다.
 * 실행: npm run e2e
 */
const PORT = 4180;

export default defineConfig({
  testDir: 'tests/e2e',
  // 시험용 크롬은 그래픽을 소프트웨어로 그려서 느리다 (설계안 9절 "시험할 때 주의").
  // GitHub 시험 컴퓨터는 이 작업 환경보다 열 배쯤 느려서(동작 하나에 40~60초) 넉넉히
  timeout: 1_200_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  // GitHub에서는 조각(shard)마다 컴퓨터 한 대 → 한 번에 하나씩 (그래픽을 나눠 쓰면 더 느려짐)
  workers: process.env.CI ? 1 : 2,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${PORT}/fairytale-rescue/`,
    viewport: { width: 1280, height: 800 },
    trace: 'off',
    acceptDownloads: true,
  },
  webServer: {
    command: `npx vite preview --outDir dist-test --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/fairytale-rescue/`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
