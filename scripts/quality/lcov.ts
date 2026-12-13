// Leitura do `coverage/lcov.info` que o vitest grava no `test:cov` (reporter lcovonly), para o gate da
// cobertura do que mudou (refatoração de 2026-12-13). Só linhas (DA) e ramos (BRDA) interessam.
import path from 'node:path';

export type BranchHit = { line: number; taken: number };
export type FileCoverage = {
  lines: Map<number, number>;
  branches: BranchHit[];
};
/** Arquivo (relativo ao app) → linhas com execuções e ramos. */
export type CoverageReport = Map<string, FileCoverage>;

const toAppPath = (file: string, appDir: string): string =>
  (path.isAbsolute(file) ? path.relative(appDir, file) : file).replaceAll(
    '\\',
    '/',
  );

function startFile(report: CoverageReport, file: string): FileCoverage {
  const coverage: FileCoverage = { lines: new Map(), branches: [] };
  report.set(file, coverage);
  return coverage;
}

function addLine(coverage: FileCoverage, fields: string): void {
  const [line, hits] = fields.split(',').map(Number);
  coverage.lines.set(line, Math.max(coverage.lines.get(line) ?? 0, hits));
}

function addBranch(coverage: FileCoverage, fields: string): void {
  const [line, , , taken] = fields.split(',');
  coverage.branches.push({
    line: Number(line),
    taken: taken === '-' ? 0 : Number(taken),
  });
}

function readRecord(
  raw: string,
  current: FileCoverage | undefined,
): FileCoverage | undefined {
  if (raw === 'end_of_record' || !current) return undefined;
  if (raw.startsWith('DA:')) addLine(current, raw.slice(3));
  if (raw.startsWith('BRDA:')) addBranch(current, raw.slice(5));
  return current;
}

/**
 * Converte o lcov em mapa por arquivo, com caminho relativo ao app (o vitest pode gravar caminho absoluto).
 *
 * @example parseLcov('SF:src/a.ts\nDA:3,1\nend_of_record\n', '/repo/backend').get('src/a.ts');
 */
export function parseLcov(content: string, appDir: string): CoverageReport {
  const report: CoverageReport = new Map();
  let current: FileCoverage | undefined;
  for (const raw of content.split(/\r?\n/)) {
    current = raw.startsWith('SF:')
      ? startFile(report, toAppPath(raw.slice(3), appDir))
      : readRecord(raw, current);
  }
  return report;
}
