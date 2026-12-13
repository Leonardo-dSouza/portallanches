// Testes da leitura do lcov do vitest.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseLcov } from './lcov.ts';

const LCOV = [
  'TN:',
  'SF:/repo/backend/src/a.ts',
  'FN:1,soma',
  'DA:1,3',
  'DA:2,0',
  'BRDA:2,0,0,1',
  'BRDA:2,0,1,-',
  'end_of_record',
  'SF:src/b.ts',
  'DA:5,1',
  'end_of_record',
].join('\n');

describe('parseLcov', () => {
  it('lê linhas e ramos por arquivo, com caminho relativo ao app', () => {
    const report = parseLcov(LCOV, '/repo/backend');
    const first = report.get('src/a.ts');
    assert.deepEqual(
      [...(first?.lines ?? [])],
      [
        [1, 3],
        [2, 0],
      ],
    );
    assert.deepEqual(first?.branches, [
      { line: 2, taken: 1 },
      { line: 2, taken: 0 },
    ]);
    assert.deepEqual([...(report.get('src/b.ts')?.lines ?? [])], [[5, 1]]);
  });

  it('ignora linhas fora de um registro', () => {
    assert.equal(parseLcov('DA:1,1\nend_of_record\n', '/repo').size, 0);
  });
});
