// Orquestra o gate de integridade dos testes: só os specs que mudaram desde a base entram na soma, porque os
// outros pesam igual dos dois lados. Git e disco entram por interface, para os testes usarem fakes.
import type { GitReader } from './git-changes.ts';
import {
  addMetrics,
  isSpecPath,
  measureSpec,
  NO_METRICS,
  type SpecMetrics,
} from './spec-metrics.ts';
import {
  findRemovalReasons,
  judgeIntegrity,
  type GateResult,
} from './test-integrity.ts';

/** Lê um arquivo do app; `undefined` se ele foi apagado. */
export interface FileReader {
  read(path: string): string | undefined;
}

export type IntegrityDeps = { git: GitReader; files: FileReader };

const sumOver = (
  paths: string[],
  readContent: (path: string) => string | undefined,
): SpecMetrics =>
  paths.reduce(
    (total, path) => addMetrics(total, measureSpec(readContent(path) ?? '')),
    NO_METRICS,
  );

/**
 * Compara os specs alterados entre a base e agora e julga a integridade.
 *
 * @example runTestIntegrity('origin/main', { git: new GitCommandReader(runner), files: new FsFileReader() });
 */
export function runTestIntegrity(
  base: string,
  deps: IntegrityDeps,
): GateResult {
  const specs = deps.git.changedPaths(base).filter(isSpecPath);
  const readNow = (path: string) => deps.files.read(path);
  return judgeIntegrity({
    before: sumOver(specs, (path) => deps.git.readAt(base, path)),
    after: sumOver(specs, readNow),
    focusedFiles: specs.filter(
      (path) => measureSpec(readNow(path) ?? '').focused > 0,
    ),
    removalReasons: findRemovalReasons(deps.git.commitMessages(base)),
  });
}
