// Orquestra a catraca: roda oxlint e prettier, compara com a base e decide o código de saída.
// Processo e arquivo entram por interface (`CommandRunner`, `BaselineStore`), para os testes usarem fakes.
import type { FindingCounts, LintReport } from './ratchet.ts';
import {
  countLintFindings,
  findImprovements,
  findNewUnformatted,
  findRegressions,
  parseUnformattedList,
} from './ratchet.ts';

export type CommandResult = { stdout: string; status: number };
export interface CommandRunner {
  run(command: string, args: string[]): CommandResult;
}

/** Conteúdo do `quality-baseline.json` de cada app. */
export type QualityBaseline = { lint: FindingCounts; unformatted: string[] };
export interface BaselineStore {
  read(): QualityBaseline | undefined;
  write(baseline: QualityBaseline): void;
}

export type RatchetOptions = {
  appDir: string;
  lintTargets: string[];
  formatGlobs: string[];
  update: boolean;
};
export type RatchetDeps = { runner: CommandRunner; store: BaselineStore };
export type RatchetResult = { exitCode: 0 | 1; lines: string[] };

const OXLINT = './node_modules/.bin/oxlint';
const PRETTIER = './node_modules/.bin/prettier';
const QUALITY_CONFIG = '.oxlintrc.quality.json';
const MISSING_BASELINE: RatchetResult = {
  exitCode: 1,
  lines: ['Sem quality-baseline.json: rode com --update para criar a base.'],
};
const PROBLEMS_HEADER =
  'A qualidade piorou (limites do CLAUDE.md; catraca da Tarefa 0):';

function parseLintReport(stdout: string): LintReport {
  let parsed: Partial<LintReport> | undefined;
  try {
    parsed = JSON.parse(stdout) as Partial<LintReport>;
  } catch {
    parsed = undefined;
  }
  if (Array.isArray(parsed?.diagnostics)) return parsed as LintReport;
  throw new Error(
    `oxlint não devolveu JSON no formato { diagnostics: [...] }; veio: ${stdout.slice(0, 200)}`,
  );
}

function listUnformatted(options: RatchetOptions, runner: CommandRunner) {
  const result = runner.run(PRETTIER, [
    '--list-different',
    ...options.formatGlobs,
  ]);
  // 0 = tudo formatado, 1 = há arquivos diferentes; acima disso o prettier falhou.
  if (result.status > 1) {
    throw new Error(
      `prettier saiu com ${result.status} para ${options.formatGlobs.join(' ')}; esperado 0 ou 1`,
    );
  }
  return parseUnformattedList(result.stdout).sort();
}

function readCurrent(
  options: RatchetOptions,
  runner: CommandRunner,
): QualityBaseline {
  const lintArgs = ['-c', QUALITY_CONFIG, '-f', 'json', ...options.lintTargets];
  const lint = runner.run(OXLINT, lintArgs);
  return {
    lint: countLintFindings(parseLintReport(lint.stdout), options.appDir),
    unformatted: listUnformatted(options, runner),
  };
}

function describeProblems(
  current: QualityBaseline,
  baseline: QualityBaseline,
): string[] {
  const lint = findRegressions(current.lint, baseline.lint).map(
    (change) =>
      `${change.file}: ${change.rule} ${change.before} → ${change.after}`,
  );
  const format = findNewUnformatted(
    current.unformatted,
    baseline.unformatted,
  ).map((file) => `${file}: sem formatação (rode npm run format)`);
  const problems = [...lint, ...format];
  return problems.length ? [PROBLEMS_HEADER, ...problems] : [];
}

function saveBaseline(
  store: BaselineStore,
  baseline: QualityBaseline,
  message: string,
): RatchetResult {
  store.write(baseline);
  return { exitCode: 0, lines: [message] };
}

function tightenIfImproved(
  store: BaselineStore,
  current: QualityBaseline,
  baseline: QualityBaseline,
): RatchetResult {
  const improved =
    findImprovements(current.lint, baseline.lint).length > 0 ||
    current.unformatted.length < baseline.unformatted.length;
  if (!improved) return { exitCode: 0, lines: ['Qualidade: nada piorou.'] };
  return saveBaseline(
    store,
    current,
    'Qualidade melhorou: quality-baseline.json apertado (commite junto).',
  );
}

/**
 * Falha se algo piorou em relação à base; se algo melhorou, aperta a base sozinha.
 * Com `update`, grava a situação atual como base (uso: criar a base).
 *
 * @example runRatchet({ appDir, lintTargets: ['src'], formatGlobs: ['src/**\/*.ts'], update: false }, deps);
 */
export function runRatchet(
  options: RatchetOptions,
  deps: RatchetDeps,
): RatchetResult {
  const current = readCurrent(options, deps.runner);
  if (options.update) {
    return saveBaseline(deps.store, current, 'quality-baseline.json gravado.');
  }
  const baseline = deps.store.read();
  if (!baseline) return MISSING_BASELINE;
  const problems = describeProblems(current, baseline);
  if (problems.length) return { exitCode: 1, lines: problems };
  return tightenIfImproved(deps.store, current, baseline);
}
