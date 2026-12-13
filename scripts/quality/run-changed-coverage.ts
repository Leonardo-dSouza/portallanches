// Orquestra o gate da cobertura do que mudou: lê o lcov do `test:cov`, o diff desde a base e julga.
// Git e disco entram por interface, para os testes usarem fakes.
import {
  judgeChangedCoverage,
  linesToCheck,
  measureChangedCoverage,
  type CoverageThresholds,
} from './changed-coverage.ts';
import { parseChangedLines } from './changed-lines.ts';
import type { GitReader } from './git-changes.ts';
import { parseLcov } from './lcov.ts';
import type { FileReader } from './run-test-integrity.ts';
import type { GateResult } from './test-integrity.ts';

export type ChangedCoverageOptions = {
  base: string;
  appDir: string;
  /** Onde o vitest grava o lcov, relativo ao app. */
  lcovPath: string;
  /** Pasta do código medido, relativa ao app. */
  sourceDir: string;
  thresholds: CoverageThresholds;
};
export type ChangedCoverageDeps = { git: GitReader; files: FileReader };

/**
 * Mede a cobertura só das linhas novas ou alteradas desde a base.
 *
 * @example runChangedCoverage({ base: 'origin/main', appDir, lcovPath: 'coverage/lcov.info', sourceDir: 'src', thresholds }, deps);
 */
export function runChangedCoverage(
  options: ChangedCoverageOptions,
  deps: ChangedCoverageDeps,
): GateResult {
  const lcov = deps.files.read(options.lcovPath);
  if (lcov === undefined) {
    const hint = `sem ${options.lcovPath}: rode npm run test:cov antes do check:changed-coverage`;
    return { exitCode: 1, lines: [hint] };
  }
  const report = parseLcov(lcov, options.appDir);
  const diff = deps.git.zeroContextDiff(options.base, options.sourceDir);
  const changedPaths = deps.git.changedPaths(options.base);
  const targets = linesToCheck(parseChangedLines(diff), changedPaths, report);
  return judgeChangedCoverage(
    measureChangedCoverage(report, targets),
    options.thresholds,
  );
}
