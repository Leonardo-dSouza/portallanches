// Testes da leitura do diff sem contexto.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseChangedLines } from './changed-lines.ts';

const DIFF = [
  'diff --git a/src/a.ts b/src/a.ts',
  '--- a/src/a.ts',
  '+++ b/src/a.ts',
  '@@ -3,0 +4,2 @@ function x() {',
  '+  const y = 1;',
  '+++counter;',
  '@@ -10 +12 @@',
  '-old',
  '+new',
  'diff --git a/src/b.ts b/src/b.ts',
  '--- a/src/b.ts',
  '+++ b/src/b.ts',
  '@@ -7,2 +6,0 @@',
  '-apagada',
  '-apagada',
  'diff --git a/src/c.ts b/src/c.ts',
  '--- a/src/c.ts',
  '+++ /dev/null',
  '@@ -1,2 +0,0 @@',
].join('\n');

describe('parseChangedLines', () => {
  it('pega as linhas novas de cada hunk na versão atual', () => {
    const changed = parseChangedLines(DIFF);
    assert.deepEqual([...(changed.get('src/a.ts') ?? [])], [4, 5, 12]);
  });

  it('arquivo só com linhas apagadas entra vazio; arquivo apagado não entra', () => {
    const changed = parseChangedLines(DIFF);
    assert.equal(changed.get('src/b.ts')?.size, 0);
    assert.equal(changed.has('src/c.ts'), false);
  });

  it('linha adicionada que começa com ++ não vira arquivo', () => {
    assert.equal(parseChangedLines(DIFF).has('counter;'), false);
  });
});
