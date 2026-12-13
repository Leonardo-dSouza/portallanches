// Testes do juiz da cobertura do que mudou e do orquestrador (git e disco por fakes nomeados).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CHANGED_COVERAGE_THRESHOLDS,
  formatRanges,
  judgeChangedCoverage,
  linesToCheck,
  measureChangedCoverage,
} from './changed-coverage.ts';
import { parseChangedLines } from './changed-lines.ts';
import { FakeFileReader, FakeGitReader } from './git-fakes.ts';
import { parseLcov } from './lcov.ts';
import { runChangedCoverage } from './run-changed-coverage.ts';

// src/a.ts: linhas 1–4 instrumentadas, 3 e 4 sem teste; ramo na linha 2 com um lado só.
// src/novo.ts: arquivo novo fora do git, 2 linhas, 1 coberta.
const LCOV = [
  'SF:src/a.ts',
  'DA:1,1',
  'DA:2,1',
  'DA:3,0',
  'DA:4,0',
  'BRDA:2,0,0,1',
  'BRDA:2,0,1,0',
  'end_of_record',
  'SF:src/novo.ts',
  'DA:1,1',
  'DA:2,0',
  'end_of_record',
].join('\n');
const DIFF = '+++ b/src/a.ts\n@@ -1,0 +1,2 @@\n';
const REPORT = parseLcov(LCOV, '/repo/backend');

describe('linesToCheck', () => {
  it('usa o diff e conta inteiro o arquivo novo; ignora o que não está no lcov', () => {
    const paths = ['src/a.ts', 'src/novo.ts', 'src/a.spec.ts'];
    const targets = linesToCheck(parseChangedLines(DIFF), paths, REPORT);
    assert.deepEqual([...(targets.get('src/a.ts') ?? [])], [1, 2]);
    assert.deepEqual([...(targets.get('src/novo.ts') ?? [])], [1, 2]);
    assert.equal(targets.has('src/a.spec.ts'), false);
  });
});

describe('measureChangedCoverage', () => {
  it('soma linhas e ramos das linhas alteradas e aponta as sem teste', () => {
    const targets = linesToCheck(
      parseChangedLines(DIFF),
      ['src/a.ts', 'src/novo.ts'],
      REPORT,
    );
    const result = measureChangedCoverage(REPORT, targets);
    assert.deepEqual(result.lines, { covered: 3, total: 4 });
    assert.deepEqual(result.branches, { covered: 1, total: 2 });
    assert.deepEqual(result.gaps, [{ path: 'src/novo.ts', uncovered: [2] }]);
  });
});

describe('judgeChangedCoverage', () => {
  it('passa sem nada medível', () => {
    const empty = {
      lines: { covered: 0, total: 0 },
      branches: { covered: 0, total: 0 },
      gaps: [],
    };
    assert.equal(
      judgeChangedCoverage(empty, CHANGED_COVERAGE_THRESHOLDS).exitCode,
      0,
    );
  });

  it('falha abaixo do mínimo e lista as faixas sem teste', () => {
    const low = {
      lines: { covered: 1, total: 4 },
      branches: { covered: 2, total: 2 },
      gaps: [{ path: 'src/a.ts', uncovered: [3, 4, 9] }],
    };
    const result = judgeChangedCoverage(low, CHANGED_COVERAGE_THRESHOLDS);
    assert.equal(result.exitCode, 1);
    assert.ok(
      result.lines.includes('Linhas alteradas: 25.0% (1/4; mínimo 80%)'),
    );
    assert.ok(result.lines.includes('  src/a.ts: linhas sem teste 3-4, 9'));
  });
});

describe('formatRanges', () => {
  it('junta linhas seguidas', () => {
    assert.equal(formatRanges([1, 2, 3, 7, 9, 10]), '1-3, 7, 9-10');
  });
});

describe('runChangedCoverage', () => {
  const options = {
    base: 'origin/main',
    appDir: '/repo/backend',
    lcovPath: 'coverage/lcov.info',
    sourceDir: 'src',
    thresholds: CHANGED_COVERAGE_THRESHOLDS,
  };

  it('pede o test:cov quando falta o lcov', () => {
    const deps = { git: new FakeGitReader({}), files: new FakeFileReader({}) };
    const result = runChangedCoverage(options, deps);
    assert.equal(result.exitCode, 1);
    assert.match(result.lines[0], /rode npm run test:cov/);
  });

  it('mede o diff contra o lcov e falha nos ramos (50% < 70%)', () => {
    const git = new FakeGitReader({ changed: ['src/a.ts'], diff: DIFF });
    const files = new FakeFileReader({ 'coverage/lcov.info': LCOV });
    const result = runChangedCoverage(options, { git, files });
    assert.equal(result.exitCode, 1);
    assert.ok(
      result.lines.includes('Ramos alterados: 50.0% (1/2; mínimo 70%)'),
    );
  });
});
