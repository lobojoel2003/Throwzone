import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string;
};

function gitCommit(): string {
  try {
    return execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return 'unknown';
  }
}

const commit = process.env.GITHUB_SHA ?? gitCommit();
const buildNumber = process.env.BUILD_NUMBER ?? process.env.GITHUB_RUN_NUMBER ?? '0';
const channel =
  process.env.RELEASE_CHANNEL ??
  (process.env.GITHUB_REF_TYPE === 'tag' ? 'release' : process.env.CI ? 'ci' : 'local');

/** Build metadata baked into the app and written to dist/build.json. */
export const buildInfo = {
  version: pkg.version,
  buildNumber,
  commit: commit.slice(0, 7),
  fullCommit: commit,
  date: process.env.BUILD_DATE ?? new Date().toISOString(),
  channel,
};

function buildInfoFile(): Plugin {
  return {
    name: 'throwzone-build-info',
    apply: 'build',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'build.json',
        source: `${JSON.stringify(buildInfo, null, 2)}\n`,
      });
    },
  };
}

export default defineConfig({
  // Relative asset URLs: the same build works at a domain root, on GitHub Pages and from the release zip.
  base: process.env.BASE_PATH ?? './',
  define: {
    __BUILD_INFO__: JSON.stringify(buildInfo),
  },
  resolve: {
    alias: {
      '@throwzone/geometry': fileURLToPath(
        new URL('../../packages/geometry/src/index.ts', import.meta.url),
      ),
    },
  },
  plugins: [buildInfoFile()],
  build: {
    target: 'es2022',
    sourcemap: true,
    chunkSizeWarningLimit: 1600,
  },
  server: { port: 5173 },
  preview: { port: 4173 },
});
