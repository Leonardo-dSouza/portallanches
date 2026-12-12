// Testes do orquestrador da catraca: processo e arquivo da base entram por fakes nomeados.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { CommandResult, CommandRunner } from './run-ratchet.ts';
import {
  runRatchet,
  type BaselineStore,
  type QualityBaseline,
  type RatchetOptions,
} from './run-ratchet.ts';

/** Devolve saídas prontas para o oxlint e o prettier e guarda o que foi chamado. */
class FakeCommandRunner implements CommandRunner {
  readonly calls: string[][] = [];
  private readonly lintStdout: string;
  private readonly prettierStdout: string;

  constructor(lintStdout: string, prettierStdout: string) {
    this.lintStdout = lintStdout;
    this.prettierStdout = prettierStdout;
  }

  run(command: string, args: string[]): CommandResult {
    this.calls.push([command, ...args]);
    const stdout = command.endsWith('oxlint')
      ? this.lintStdout
      : this.prettierStdout;
    return { stdout, status: stdout ? 1 : 0 };
  }
}

/** Base guardada em memória no lugar do `quality-baseline.json`. */
class InMemoryBaselineStore implements BaselineStore {
  saved: QualityBaseline | undefined;

  constructor(saved: QualityBaseline | undefined) {
    this.saved = saved;
  }
  read(): QualityBaseline | undefined {
    return this.saved;
  }
  write(baseline: QualityBaseline): void {
    this.saved = baseline;
  }
}

const OPTIONS: RatchetOptions = {
  appDir: '/repo/backend',
  lintTargets: ['src'],
  formatGlobs: ['src/**/*.ts'],
  update: false,
};

const lintJson = (...files: string[]): string =>
  JSON.stringify({
    diagnostics: files.map((filename) => ({
      filename,
      code: 'eslint(max-depth)',
    })),
  });

const baselineWith = (count: number, unformatted: string[] = []) => ({
  lint: count ? { 'src/a.ts': { 'eslint(max-depth)': count } } : {},
  unformatted,
});

describe('runRatchet', () => {
  it('passa quando nada piorou', () => {
    const store = new InMemoryBaselineStore(baselineWith(1));
    const runner = new FakeCommandRunner(lintJson('src/a.ts'), '');

    const result = runRatchet(OPTIONS, { runner, store });

    assert.equal(result.exitCode, 0);
  });

  it('falha e diz o arquivo quando um achado novo aparece', () => {
    const store = new InMemoryBaselineStore(baselineWith(1));
    const runner = new FakeCommandRunner(lintJson('src/a.ts', 'src/a.ts'), '');

    const result = runRatchet(OPTIONS, { runner, store });

    assert.equal(result.exitCode, 1);
    assert.match(result.lines.join('\n'), /src\/a\.ts.*max-depth.*1 → 2/);
  });

  it('falha quando um arquivo fora da lista está sem formatação', () => {
    const store = new InMemoryBaselineStore(baselineWith(0, ['src/velho.ts']));
    const runner = new FakeCommandRunner(
      lintJson(),
      'src/velho.ts\nsrc/novo.ts\n',
    );

    const result = runRatchet(OPTIONS, { runner, store });

    assert.equal(result.exitCode, 1);
    assert.match(result.lines.join('\n'), /src\/novo\.ts/);
  });

  it('aperta a base sozinha quando algo melhorou', () => {
    const store = new InMemoryBaselineStore(baselineWith(2, ['src/velho.ts']));
    const runner = new FakeCommandRunner(lintJson('src/a.ts'), '');

    const result = runRatchet(OPTIONS, { runner, store });

    assert.equal(result.exitCode, 0);
    assert.deepEqual(store.saved, baselineWith(1));
  });

  it('não regrava a base quando nada mudou', () => {
    const original = baselineWith(1);
    const store = new InMemoryBaselineStore(original);
    const runner = new FakeCommandRunner(lintJson('src/a.ts'), '');

    runRatchet(OPTIONS, { runner, store });

    assert.equal(store.saved, original);
  });

  it('cria a base com --update', () => {
    const store = new InMemoryBaselineStore(undefined);
    const runner = new FakeCommandRunner(lintJson('src/a.ts'), 'src/b.ts\n');

    const result = runRatchet({ ...OPTIONS, update: true }, { runner, store });

    assert.equal(result.exitCode, 0);
    assert.deepEqual(store.saved, baselineWith(1, ['src/b.ts']));
  });

  it('falha pedindo --update quando ainda não existe base', () => {
    const store = new InMemoryBaselineStore(undefined);
    const runner = new FakeCommandRunner(lintJson(), '');

    const result = runRatchet(OPTIONS, { runner, store });

    assert.equal(result.exitCode, 1);
    assert.match(result.lines.join('\n'), /--update/);
  });

  it('chama o oxlint com a config de qualidade e os alvos pedidos', () => {
    const store = new InMemoryBaselineStore(baselineWith(0));
    const runner = new FakeCommandRunner(lintJson(), '');

    runRatchet(OPTIONS, { runner, store });

    assert.deepEqual(runner.calls[0], [
      './node_modules/.bin/oxlint',
      '-c',
      '.oxlintrc.quality.json',
      '-f',
      'json',
      'src',
    ]);
  });

  it('explica quando o oxlint não devolve JSON', () => {
    const store = new InMemoryBaselineStore(baselineWith(0));
    const runner = new FakeCommandRunner('Illegal instruction', '');

    assert.throws(
      () => runRatchet(OPTIONS, { runner, store }),
      /oxlint não devolveu JSON.*Illegal instruction/,
    );
  });
});
