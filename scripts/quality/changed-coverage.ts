// Juiz do gate da cobertura do que mudou (modelo do check-changed-coverage do Stardust, decisão de
// 2026-12-13): as linhas novas ou alteradas de cada app precisam de 80% de linhas e 70% de ramos cobertos.
// Arquivo fora do lcov (spec, fixture, gerado, fora do coverage.include) não conta.
import type { ChangedLines } from './changed-lines.ts';
import type { CoverageReport, FileCoverage } from './lcov.ts';
import type { GateResult } from './test-integrity.ts';

export type Ratio = { covered: number; total: number };
export type FileGap = { path: string; uncovered: number[] };
export type ChangedCoverage = {
  lines: Ratio;
  branches: Ratio;
  gaps: FileGap[];
};
export type CoverageThresholds = { lines: number; branches: number };

export const CHANGED_COVERAGE_THRESHOLDS: CoverageThresholds = {
  lines: 80,
  branches: 70,
};
const MAX_GAPS_SHOWN = 15;

/**
 * Linhas a medir por arquivo: as do diff; arquivo novo fora do git (sem diff) conta inteiro.
 *
 * @example linesToCheck(parseChangedLines(diff), git.changedPaths(base), report);
 */
export function linesToCheck(
  changed: ChangedLines,
  changedPaths: string[],
  report: CoverageReport,
): ChangedLines {
  const targets: ChangedLines = new Map();
  for (const file of changedPaths) {
    const coverage = report.get(file);
    if (!coverage) continue;
    targets.set(file, changed.get(file) ?? new Set(coverage.lines.keys()));
  }
  return targets;
}

const addRatio = (left: Ratio, right: Ratio): Ratio => ({
  covered: left.covered + right.covered,
  total: left.total + right.total,
});

function measureFile(coverage: FileCoverage, lines: Set<number>) {
  const measured = [...lines].filter((line) => coverage.lines.has(line));
  const uncovered = measured.filter((line) => coverage.lines.get(line) === 0);
  const branches = coverage.branches.filter((branch) => lines.has(branch.line));
  return {
    lines: {
      covered: measured.length - uncovered.length,
      total: measured.length,
    },
    branches: {
      covered: branches.filter((branch) => branch.taken > 0).length,
      total: branches.length,
    },
    uncovered: uncovered.sort((a, b) => a - b),
  };
}

/** @example measureChangedCoverage(report, linesToCheck(changed, paths, report)); */
export function measureChangedCoverage(
  report: CoverageReport,
  targets: ChangedLines,
): ChangedCoverage {
  const result: ChangedCoverage = {
    lines: { covered: 0, total: 0 },
    branches: { covered: 0, total: 0 },
    gaps: [],
  };
  for (const [file, lines] of targets) {
    const coverage = report.get(file);
    if (!coverage) continue;
    const measured = measureFile(coverage, lines);
    result.lines = addRatio(result.lines, measured.lines);
    result.branches = addRatio(result.branches, measured.branches);
    if (measured.uncovered.length) {
      result.gaps.push({ path: file, uncovered: measured.uncovered });
    }
  }
  return result;
}

/**
 * Junta linhas seguidas em faixas.
 *
 * @example formatRanges([3, 4, 5, 9]); // '3-5, 9'
 */
export function formatRanges(lines: number[]): string {
  const ranges: [number, number][] = [];
  for (const line of lines) {
    const last = ranges.at(-1);
    if (last && line === last[1] + 1) last[1] = line;
    else ranges.push([line, line]);
  }
  return ranges
    .map(([start, end]) => (start === end ? `${start}` : `${start}-${end}`))
    .join(', ');
}

const percent = (ratio: Ratio): number =>
  ratio.total === 0 ? 100 : (100 * ratio.covered) / ratio.total;

const describeRatio = (name: string, ratio: Ratio, minimum: number): string =>
  `${name}: ${percent(ratio).toFixed(1)}% (${ratio.covered}/${ratio.total}; mínimo ${minimum}%)`;

function describeGaps(gaps: FileGap[]): string[] {
  const worst = [...gaps].sort(
    (a, b) => b.uncovered.length - a.uncovered.length,
  );
  return worst
    .slice(0, MAX_GAPS_SHOWN)
    .map(
      (gap) => `  ${gap.path}: linhas sem teste ${formatRanges(gap.uncovered)}`,
    );
}

/**
 * Falha se as linhas ou os ramos alterados ficarem abaixo do mínimo; sem nada medível, passa.
 *
 * @example judgeChangedCoverage(measured, CHANGED_COVERAGE_THRESHOLDS);
 */
export function judgeChangedCoverage(
  result: ChangedCoverage,
  thresholds: CoverageThresholds,
): GateResult {
  const summary = [
    describeRatio('Linhas alteradas', result.lines, thresholds.lines),
    describeRatio('Ramos alterados', result.branches, thresholds.branches),
  ];
  const failed =
    percent(result.lines) < thresholds.lines ||
    percent(result.branches) < thresholds.branches;
  if (!failed) return { exitCode: 0, lines: summary };
  const header =
    'Cobertura do que mudou abaixo do mínimo (gate da refatoração, 2026-12-13):';
  return {
    exitCode: 1,
    lines: [header, ...summary, ...describeGaps(result.gaps)],
  };
}
