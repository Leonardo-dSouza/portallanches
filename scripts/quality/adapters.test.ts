// Testes dos adaptadores reais da catraca: arquivo da base (pasta temporária) e leitura dos argumentos.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { JsonFileBaselineStore, parseCliArgs } from './adapters.ts';

describe('JsonFileBaselineStore', () => {
  let dir = '';
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'quality-baseline-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('devolve undefined quando o arquivo ainda não existe', () => {
    const store = new JsonFileBaselineStore(path.join(dir, 'base.json'));

    assert.equal(store.read(), undefined);
  });

  it('grava com chaves em ordem e lê de volta', () => {
    const file = path.join(dir, 'base.json');
    const store = new JsonFileBaselineStore(file);

    store.write({
      lint: { 'src/z.ts': { b: 1, a: 2 }, 'src/a.ts': { c: 3 } },
      unformatted: ['src/z.ts', 'src/a.ts'],
    });

    const text = readFileSync(file, 'utf8');
    assert.ok(text.indexOf('src/a.ts') < text.indexOf('src/z.ts'));
    assert.ok(text.endsWith('}\n'));
    assert.deepEqual(store.read(), {
      lint: { 'src/a.ts': { c: 3 }, 'src/z.ts': { a: 2, b: 1 } },
      unformatted: ['src/a.ts', 'src/z.ts'],
    });
  });
});

describe('parseCliArgs', () => {
  it('lê alvos do lint, globs do prettier e --update', () => {
    const argv = ['--lint', 'src', '--format', 'src/**/*.ts', '--update'];

    assert.deepEqual(parseCliArgs(argv, '/repo/backend'), {
      appDir: '/repo/backend',
      lintTargets: ['src'],
      formatGlobs: ['src/**/*.ts'],
      update: true,
    });
  });

  it('exige --lint e --format, dizendo o formato esperado', () => {
    assert.throws(
      () => parseCliArgs(['--lint', 'src'], '/repo/backend'),
      /--format.*esperado/,
    );
  });
});
