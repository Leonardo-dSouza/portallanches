// Regras puras da catraca de qualidade (Tarefa 0 do assistente, 2026-12-11).
// Modelo dos gates do Stardust (check-complexity.mjs): o código antigo não pode piorar e o novo nasce
// dentro dos limites do CLAUDE.md. Nada aqui lê disco ou roda processo; isso fica em `run-ratchet.ts`.
import path from 'node:path';

/** Um achado do `oxlint -f json`: só os campos que a catraca usa. */
export type LintFinding = { filename: string; code: string };
export type LintReport = { diagnostics: LintFinding[] };

/** Arquivo (relativo ao app) → regra (`eslint(max-depth)`) → quantidade. */
export type FindingCounts = Record<string, Record<string, number>>;

export type CountChange = {
  file: string;
  rule: string;
  before: number;
  after: number;
};

const relativeToApp = (filename: string, appDir: string): string =>
  path.isAbsolute(filename) ? path.relative(appDir, filename) : filename;

/**
 * Agrupa os achados do oxlint por arquivo e regra.
 *
 * @example countLintFindings(JSON.parse(stdout), process.cwd());
 */
export function countLintFindings(
  report: LintReport,
  appDir: string,
): FindingCounts {
  const counts: FindingCounts = {};
  for (const { filename, code } of report.diagnostics) {
    const file = relativeToApp(filename, appDir);
    const rules = (counts[file] ??= {});
    rules[code] = (rules[code] ?? 0) + 1;
  }
  return counts;
}

const countOf = (counts: FindingCounts, file: string, rule: string): number =>
  counts[file]?.[rule] ?? 0;

/** Todas as combinações arquivo+regra que aparecem em `counts`. */
const pairsOf = (counts: FindingCounts): [string, string][] =>
  Object.entries(counts).flatMap(([file, rules]) =>
    Object.keys(rules).map((rule): [string, string] => [file, rule]),
  );

const changesOf = (
  pairs: [string, string][],
  current: FindingCounts,
  baseline: FindingCounts,
): CountChange[] =>
  pairs.map(([file, rule]) => ({
    file,
    rule,
    before: countOf(baseline, file, rule),
    after: countOf(current, file, rule),
  }));

/**
 * O que subiu em relação à base; arquivo novo conta a partir de zero.
 *
 * @example findRegressions(current, baseline.lint).length === 0;
 */
export function findRegressions(
  current: FindingCounts,
  baseline: FindingCounts,
): CountChange[] {
  return changesOf(pairsOf(current), current, baseline).filter(
    (change) => change.after > change.before,
  );
}

/**
 * O que caiu em relação à base, inclusive arquivo que zerou ou foi apagado.
 *
 * @example if (findImprovements(current, baseline.lint).length) suggestUpdate();
 */
export function findImprovements(
  current: FindingCounts,
  baseline: FindingCounts,
): CountChange[] {
  return changesOf(pairsOf(baseline), current, baseline).filter(
    (change) => change.after < change.before,
  );
}

/**
 * Lê a saída do `prettier --list-different` (um caminho por linha).
 *
 * @example parseUnformattedList('src/a.ts\n'); // ['src/a.ts']
 */
export function parseUnformattedList(stdout: string): string[] {
  return stdout
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

/**
 * Arquivos sem formatação que não estavam na lista congelada.
 *
 * @example findNewUnformatted(['src/novo.ts'], []); // ['src/novo.ts']
 */
export function findNewUnformatted(
  current: string[],
  baseline: string[],
): string[] {
  const frozen = new Set(baseline);
  return current.filter((file) => !frozen.has(file));
}
