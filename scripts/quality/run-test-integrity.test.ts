// Testes do orquestrador do gate de integridade: git e disco entram por fakes nomeados.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { GitReader } from './git-changes.ts';
import { runTestIntegrity, type FileReader } from './run-test-integrity.ts';

/** Git em memória: arquivos na base, lista de alterados e mensagens dos commits. */
class FakeGitReader implements GitReader {
  private readonly atBase: Record<string, string>;
  private readonly changed: string[];
  private readonly messages: string;

  constructor(
    atBase: Record<string, string>,
    changed: string[],
    messages = '',
  ) {
    this.atBase = atBase;
    this.changed = changed;
    this.messages = messages;
  }
  changedPaths(): string[] {
    return this.changed;
  }
  readAt(_base: string, path: string): string | undefined {
    return this.atBase[path];
  }
  commitMessages(): string {
    return this.messages;
  }
  zeroContextDiff(): string {
    return '';
  }
}

/** Disco em memória: o estado atual dos arquivos. */
class FakeFileReader implements FileReader {
  private readonly now: Record<string, string>;

  constructor(now: Record<string, string>) {
    this.now = now;
  }
  read(path: string): string | undefined {
    return this.now[path];
  }
}

const TWO_CASES =
  "it('a', () => { expect(1).toBe(1); }); it('b', () => { expect(2).toBe(2); });";
const ONE_CASE = "it('a', () => { expect(1).toBe(1); });";

describe('runTestIntegrity', () => {
  it('passa quando o teste muda de arquivo', () => {
    const git = new FakeGitReader({ 'src/Big.spec.tsx': TWO_CASES }, [
      'src/Big.spec.tsx',
      'src/Small.spec.tsx',
    ]);
    const files = new FakeFileReader({
      'src/Big.spec.tsx': ONE_CASE,
      'src/Small.spec.tsx': ONE_CASE,
    });
    assert.equal(runTestIntegrity('origin/main', { git, files }).exitCode, 0);
  });

  it('falha quando um spec é apagado sem trailer', () => {
    const git = new FakeGitReader({ 'src/a.spec.ts': TWO_CASES }, [
      'src/a.spec.ts',
    ]);
    const result = runTestIntegrity('origin/main', {
      git,
      files: new FakeFileReader({}),
    });
    assert.equal(result.exitCode, 1);
  });

  it('aceita o spec apagado com trailer no commit', () => {
    const git = new FakeGitReader(
      { 'src/a.spec.ts': TWO_CASES },
      ['src/a.spec.ts'],
      'Testes-removidos: tela saiu',
    );
    assert.equal(
      runTestIntegrity('origin/main', { git, files: new FakeFileReader({}) })
        .exitCode,
      0,
    );
  });

  it('ignora arquivos que não são spec e acusa .only no spec alterado', () => {
    const git = new FakeGitReader({}, ['src/a.ts', 'src/b.spec.ts']);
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
