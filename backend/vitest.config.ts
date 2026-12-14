import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

export default defineConfig({
  // Resolves the path aliases declared in tsconfig.json, including the ones
  // added by `nest g library`.
  plugins: [tsconfigPaths()],
  test: {
    globals: true,
    root: './',
    include: ['**/*.spec.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/generated/**', 'src/**/*.spec.ts', 'src/**/*.fixture.ts'],
      // lcovonly grava coverage/lcov.info para o check:changed-coverage (cobertura do que mudou, 2026-12-13).
      reporter: ['text-summary', 'lcovonly'],
      // Catraca da Tarefa 0 (2026-12-11): pisos medidos nesse dia; a cobertura não pode cair e,
      // quando sobe, o vitest regrava os pisos aqui (arredondados para baixo). Commite junto.
      thresholds: {
        autoUpdate: (newThreshold: number) => Math.floor(newThreshold),
        statements: 86,
        branches: 85,
        functions: 81,
        lines: 86,
      },
    },
  },
});
