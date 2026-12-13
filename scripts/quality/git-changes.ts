// Leitura do git para os gates que comparam com uma base (integridade dos testes e cobertura do que mudou,
// refatoração de 2026-12-13). Roda de dentro do app (cwd = backend/ ou frontend/), com caminhos relativos a ele.
import type { CommandRunner } from './run-ratchet.ts';

const ZERO_SHA = /^0+$/;

/**
 * Base da comparação: `QUALITY_BASE` do CI (sha anterior do push ou base do PR); sem ela, `origin/main`.
 * O push que cria um branch manda o sha anterior todo em zeros: aí compara com o commit anterior.
 *
 * @example resolveBase({ QUALITY_BASE: 'a1b2c3' }); // 'a1b2c3'
 */
export function resolveBase(env: Record<string, string | undefined>): string {
  const base = env.QUALITY_BASE?.trim();
  if (!base) return 'origin/main';
  return ZERO_SHA.test(base) ? 'HEAD~1' : base;
}

/** O que os gates leem do git; os testes usam um fake com o mesmo formato. */
export interface GitReader {
  /** Arquivos do app que mudaram desde a base (commitados, não commitados e novos fora do git). */
  changedPaths(base: string): string[];
  /** Conteúdo do arquivo na base; `undefined` se ele não existia lá. */
  readAt(base: string, path: string): string | undefined;
  /** Mensagens dos commits entre a base e o HEAD. */
  commitMessages(base: string): string;
  /** `git diff -U0` da base até a árvore de trabalho, só no caminho pedido. */
  zeroContextDiff(base: string, pathspec: string): string;
}

const splitLines = (stdout: string): string[] =>
  stdout.split('\n').filter((line) => line.length > 0);

/** `GitReader` de verdade, rodando `git` pelo `CommandRunner` no diretório do app. */
export class GitCommandReader implements GitReader {
  private readonly runner: CommandRunner;

  constructor(runner: CommandRunner) {
    this.runner = runner;
  }

  changedPaths(base: string): string[] {
    this.assertCommit(base);
    const diff = this.ok([
      'diff',
      '--name-only',
      '--no-renames',
      '--relative',
      base,
      '--',
    ]);
    const untracked = this.ok(['ls-files', '--others', '--exclude-standard']);
    return [...new Set([...splitLines(diff), ...splitLines(untracked)])].sort();
  }

  readAt(base: string, path: string): string | undefined {
    const result = this.runner.run('git', ['show', `${base}:./${path}`]);
    return result.status === 0 ? result.stdout : undefined;
  }

  commitMessages(base: string): string {
    return this.ok(['log', '--format=%B', `${base}..HEAD`]);
  }

  zeroContextDiff(base: string, pathspec: string): string {
    const args = [
      'diff',
      '-U0',
      '--no-renames',
      '--no-ext-diff',
      '--relative',
      base,
      '--',
      pathspec,
    ];
    return this.ok(args);
  }

  private assertCommit(base: string): void {
    const result = this.runner.run('git', [
      'rev-parse',
      '--verify',
      '--quiet',
      `${base}^{commit}`,
    ]);
    if (result.status === 0) return;
    throw new Error(
      `a base "${base}" não é um commit deste repositório; rode git fetch origin main ou defina QUALITY_BASE com um sha`,
    );
  }

  private ok(args: string[]): string {
    const result = this.runner.run('git', args);
    if (result.status !== 0) {
      throw new Error(
        `git ${args.join(' ')} saiu com ${result.status}; esperado 0`,
      );
    }
    return result.stdout;
  }
}
