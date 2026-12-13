// Testes da leitura do git: a base do CI e os comandos que o `GitCommandReader` roda (processo por fake).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { GitCommandReader, resolveBase } from './git-changes.ts';
import type { CommandResult, CommandRunner } from './run-ratchet.ts';

/** Responde pelo primeiro argumento do git e guarda as chamadas. */
class ScriptedGitRunner implements CommandRunner {
  readonly calls: string[][] = [];
  private readonly answers: Record<string, CommandResult>;

  constructor(answers: Record<string, CommandResult>) {
    this.answers = answers;
  }
  run(command: string, args: string[]): CommandResult {
    this.calls.push([command, ...args]);
    return this.answers[args[0]] ?? { stdout: '', status: 0 };
  }
}

describe('resolveBase', () => {
  it('usa QUALITY_BASE, cai para origin/main sem ela e para HEAD~1 com zeros', () => {
    assert.equal(resolveBase({ QUALITY_BASE: 'a1b2c3' }), 'a1b2c3');
    assert.equal(resolveBase({}), 'origin/main');
    assert.equal(resolveBase({ QUALITY_BASE: ' ' }), 'origin/main');
    assert.equal(
      resolveBase({ QUALITY_BASE: '0000000000000000000000000000000000000000' }),
      'HEAD~1',
    );
  });
});

describe('GitCommandReader', () => {
  it('junta alterados e novos fora do git, sem repetir', () => {
    const runner = new ScriptedGitRunner({
      diff: { stdout: 'src/b.ts\nsrc/a.ts\n', status: 0 },
      'ls-files': { stdout: 'src/a.ts\nsrc/c.ts\n', status: 0 },
    });
    assert.deepEqual(new GitCommandReader(runner).changedPaths('origin/main'), [
      'src/a.ts',
      'src/b.ts',
      'src/c.ts',
    ]);
  });

  it('explica quando a base não existe', () => {
    const runner = new ScriptedGitRunner({
      'rev-parse': { stdout: '', status: 1 },
    });
    assert.throws(
      () => new GitCommandReader(runner).changedPaths('nada'),
      /a base "nada" não é um commit/,
    );
  });

  it('lê o arquivo na base pelo caminho relativo ao app; ausente = undefined', () => {
    const found = new ScriptedGitRunner({
      show: { stdout: 'conteúdo', status: 0 },
    });
    assert.equal(
      new GitCommandReader(found).readAt('abc', 'src/a.ts'),
      'conteúdo',
    );
    assert.deepEqual(found.calls[0], ['git', 'show', 'abc:./src/a.ts']);
    const missing = new ScriptedGitRunner({
      show: { stdout: '', status: 128 },
    });
    assert.equal(
      new GitCommandReader(missing).readAt('abc', 'src/a.ts'),
      undefined,
    );
  });

  it('pede o diff sem contexto só no caminho dado', () => {
    const runner = new ScriptedGitRunner({});
    new GitCommandReader(runner).zeroContextDiff('abc', 'src');
    assert.deepEqual(runner.calls[0].slice(1), [
      'diff',
      '-U0',
      '--no-renames',
      '--no-ext-diff',
      '--relative',
      'abc',
      '--',
      'src',
    ]);
  });
});
