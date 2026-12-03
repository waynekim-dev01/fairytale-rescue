import { execSync } from 'node:child_process';
import JSON5 from 'json5';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import pkg from './package.json' with { type: 'json' };

/** config/game.json5 를 빌드할 때 보통 JSON으로 바꿔 준다 (게임 안에는 JSON5 읽개가 안 들어감). */
function json5Plugin(): Plugin {
  return {
    name: 'fairytale-json5',
    transform(code, id) {
      if (!id.endsWith('.json5')) return null;
      return { code: `export default ${JSON.stringify(JSON5.parse(code))};`, map: null };
    },
  };
}

/** 화면 구석에 보여 줄 커밋 번호 7자리. GitHub 배포에서는 GITHUB_SHA를 쓴다. */
function commitId(): string {
  const fromCi = process.env.GITHUB_SHA;
  if (fromCi) return fromCi.slice(0, 7);
  try {
    return execSync('git rev-parse --short=7 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return 'local';
  }
}

export default defineConfig({
  // GitHub Pages 주소가 https://waynekim-dev01.github.io/fairytale-rescue/ 라서
  base: '/fairytale-rescue/',
  plugins: [json5Plugin()],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __COMMIT__: JSON.stringify(commitId()),
  },
  build: {
    target: 'es2022',
    // 작은 그림·소리도 파일로 두어 자산 목록이 한결같게
    assetsInlineLimit: 0,
    // Phaser가 커서 경고 기준만 올림 (용량 예산은 7절)
    chunkSizeWarningLimit: 2000,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
