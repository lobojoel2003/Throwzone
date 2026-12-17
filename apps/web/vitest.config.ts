import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config.ts';

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      include: ['test/**/*.test.ts'],
      environment: 'node',
      coverage: {
        provider: 'v8',
        include: ['src/**/*.ts'],
        // Browser-only modules (WebGL map, DOM shell) are covered by the Playwright suite.
        exclude: [
          'src/main.ts',
          'src/env.d.ts',
          'src/map/**',
          'src/ui/app.ts',
          'src/ui/dialog.ts',
          'src/ui/document-view.ts',
          'src/ui/toast.ts',
          'src/data/demo.ts',
        ],
        reporter: ['text-summary', 'html', 'lcov'],
        thresholds: {
          lines: 85,
          functions: 85,
          branches: 75,
          statements: 85,
        },
      },
    },
  }),
);
