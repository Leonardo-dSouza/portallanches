// Testes do orquestrador do gate de integridade: git e disco entram por fakes nomeados.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FakeFileReader, FakeGitReader } from './git-fakes.ts';
import { runTestIntegrity } from './run-test-integrity.ts';

const TWO_CASES =
  "it('a', () => { expect(1).toBe(1); }); it('b', () => { expect(2).toBe(2); });";
const ONE_CASE = "it('a', () => { expect(1).toBe(1); });";

describe('runTestIntegrity', () => {
  it('passa quando o teste muda de arquivo', () => {
    const git = new FakeGitReader({
      atBase: { 'src/Big.spec.tsx': TWO_CASES },
      changed: ['src/Big.spec.tsx', 'src/Small.spec.tsx'],
    });
    const files = new FakeFileReader({
      'src/Big.spec.tsx': ONE_CASE,
      'src/Small.spec.tsx': ONE_CASE,
    });
    assert.equal(runTestIntegrity('origin/main', { git, files }).exitCode, 0);
  });

  it('falha quando um spec é apagado sem trailer', () => {
    const git = new FakeGitReader({
      atBase: { 'src/a.spec.ts': TWO_CASES },
      changed: ['src/a.spec.ts'],
    });
    const files = new FakeFileReader({});
    assert.equal(runTestIntegrity('origin/main', { git, files }).exitCode, 1);
  });

  it('aceita o spec apagado com trailer no commit', () => {
    const git = new FakeGitReader({
      atBase: { 'src/a.spec.ts': TWO_CASES },
      changed: ['src/a.spec.ts'],
      messages: 'Testes-removidos: tela saiu',
    });
    const files = new FakeFileReader({});
    assert.equal(runTestIntegrity('origin/main', { git, files }).exitCode, 0);
  });

  it('ignora arquivos que não são spec e acusa .only no spec alterado', () => {
    const git = new FakeGitReader({ changed: ['src/a.ts', 'src/b.spec.ts'] });
    const files = new FakeFileReader({
      'src/a.ts': 'it.skip(',
      'src/b.spec.ts': "it.only('x', () => {});",
    });
    const result = runTestIntegrity('origin/main', { git, files });
    assert.equal(result.exitCode, 1);
    assert.ok(
      result.lines.some((line) => line.startsWith('src/b.spec.ts: .only')),
    );
    assert.ok(!result.lines.some((line) => line.includes('.skip')));
  });
});
