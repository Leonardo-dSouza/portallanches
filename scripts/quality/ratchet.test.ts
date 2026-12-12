// Testes da catraca de qualidade (Tarefa 0 do assistente, 2026-12-11).
// Rodam com `node --test scripts/quality/*.test.ts` (Node 24 tira os tipos sozinho, sem build).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  countLintFindings,
  findImprovements,
  findNewUnformatted,
  findRegressions,
  parseUnformattedList,
} from './ratchet.ts';

const APP_DIR = '/repo/backend';

const finding = (filename: string, code: string) => ({ filename, code });

describe('countLintFindings', () => {
  it('conta por arquivo e por regra, com caminho relativo ao app', () => {
    const report = {
      diagnostics: [
        finding('/repo/backend/src/a.ts', 'eslint(max-depth)'),
        finding('/repo/backend/src/a.ts', 'eslint(max-depth)'),
        finding('src/b.ts', 'typescript-eslint(no-explicit-any)'),
      ],
    };

    const counts = countLintFindings(report, APP_DIR);

    assert.deepEqual(counts, {
      'src/a.ts': { 'eslint(max-depth)': 2 },
      'src/b.ts': { 'typescript-eslint(no-explicit-any)': 1 },
    });
  });

  it('devolve vazio quando não há achados', () => {
    assert.deepEqual(countLintFindings({ diagnostics: [] }, APP_DIR), {});
  });
});

describe('findRegressions', () => {
  it('acusa arquivo novo com qualquer achado', () => {
    const current = { 'src/novo.ts': { 'eslint(complexity)': 1 } };

    assert.deepEqual(findRegressions(current, {}), [
      { file: 'src/novo.ts', rule: 'eslint(complexity)', before: 0, after: 1 },
    ]);
  });

  it('acusa contagem que sobe num arquivo antigo', () => {
    const baseline = { 'src/a.ts': { 'eslint(max-depth)': 2 } };
    const current = { 'src/a.ts': { 'eslint(max-depth)': 3 } };

    assert.deepEqual(findRegressions(current, baseline), [
      { file: 'src/a.ts', rule: 'eslint(max-depth)', before: 2, after: 3 },
    ]);
  });

  it('aceita contagem igual ou menor', () => {
    const baseline = { 'src/a.ts': { 'eslint(max-depth)': 2 } };
    const current = { 'src/a.ts': { 'eslint(max-depth)': 1 } };

    assert.deepEqual(findRegressions(current, baseline), []);
  });
});

describe('findImprovements', () => {
  it('lista o que caiu, inclusive arquivo que zerou ou sumiu', () => {
    const baseline = {
      'src/a.ts': { 'eslint(max-depth)': 2 },
      'src/b.ts': { 'eslint(complexity)': 1 },
    };
    const current = { 'src/a.ts': { 'eslint(max-depth)': 1 } };

    assert.deepEqual(findImprovements(current, baseline), [
      { file: 'src/a.ts', rule: 'eslint(max-depth)', before: 2, after: 1 },
      { file: 'src/b.ts', rule: 'eslint(complexity)', before: 1, after: 0 },
    ]);
  });
});

describe('parseUnformattedList', () => {
  it('lê uma linha por arquivo e ignora linhas vazias', () => {
    assert.deepEqual(parseUnformattedList('src/a.ts\n\nsrc/b.ts\n'), [
      'src/a.ts',
      'src/b.ts',
    ]);
  });
});

describe('findNewUnformatted', () => {
  it('acusa só arquivo fora da lista congelada', () => {
    const baseline = ['src/velho.ts'];
    const current = ['src/velho.ts', 'src/novo.ts'];

    assert.deepEqual(findNewUnformatted(current, baseline), ['src/novo.ts']);
  });
});
