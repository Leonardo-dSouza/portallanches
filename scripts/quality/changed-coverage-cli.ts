// Entrada do gate da cobertura do que mudou (refatoração de 2026-12-13). Roda de dentro de cada app, depois
// do `npm run test:cov` (que grava coverage/lcov.info):
//   node ../scripts/quality/changed-coverage-cli.ts
// Base: QUALITY_BASE (o CI passa o sha anterior do push ou a base do PR); sem ela, origin/main.
import { FsFileReader, SpawnCommandRunner } from './adapters.ts';
import { CHANGED_COVERAGE_THRESHOLDS } from './changed-coverage.ts';
import { GitCommandReader, resolveBase } from './git-changes.ts';
import { runChangedCoverage } from './run-changed-coverage.ts';

const result = runChangedCoverage(
  {
    base: resolveBase(process.env),
    appDir: process.cwd(),
    lcovPath: 'coverage/lcov.info',
    sourceDir: 'src',
    thresholds: CHANGED_COVERAGE_THRESHOLDS,
  },
  {
    git: new GitCommandReader(new SpawnCommandRunner()),
    files: new FsFileReader(),
  },
);
for (const line of result.lines) console.log(line);
process.exitCode = result.exitCode;
