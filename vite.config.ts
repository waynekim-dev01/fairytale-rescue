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

/**
 * Phaser 4.2.1 그림 고르기 셰이더 고침 (6단계에서 찾음, 설계안 9절).
 * Phaser는 여러 그림 중 하나를 "번호가 정확히 같은가(==)"로 고르는데, 그림을 기울이면 계산 오차로
 * 2.9999… 같은 값이 나와 그 점이 투명하게 그려진다(그림이 잘려 보임). "0.5 안쪽이면 같은 번호"로 바꾼다.
 * Phaser를 올렸을 때 이 글자가 없으면 빌드를 멈춰서 알게 한다.
 */
export function phaserTextureIdFix(): Plugin {
  const exact0 = 'outTexDatum == 0.0';
  const exactN = 'outTexDatum == float(INDEX)';
  return {
    name: 'fairytale-phaser-texid-fix',
    transform(code, id) {
      if (!/node_modules[\\/]phaser[\\/]/.test(id) || !code.includes('ELSE_TEX_CASE')) return null;
      if (!code.includes(exact0) || !code.includes(exactN)) {
        throw new Error(
          'Phaser 셰이더 모양이 바뀌었어요. vite.config.ts의 phaserTextureIdFix를 확인해 주세요.',
        );
      }
      return {
        code: code
          .replaceAll(exact0, 'abs(outTexDatum - 0.0) < 0.5')
          .replaceAll(exactN, 'abs(outTexDatum - float(INDEX)) < 0.5'),
        map: null,
      };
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
  plugins: [json5Plugin(), phaserTextureIdFix()],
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
