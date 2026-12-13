// Fakes nomeados de git e disco para os testes dos gates (integridade dos testes e cobertura do que mudou).
import type { GitReader } from './git-changes.ts';
import type { FileReader } from './run-test-integrity.ts';

export type FakeGitState = {
  /** Conteúdo dos arquivos na base. */
  atBase?: Record<string, string>;
  /** Arquivos alterados desde a base (inclui os novos fora do git). */
  changed?: string[];
  /** Mensagens dos commits do intervalo. */
  messages?: string;
  /** Saída do `git diff -U0`. */
  diff?: string;
};

/** Git em memória, com o estado montado pelo teste. */
export class FakeGitReader implements GitReader {
  private readonly state: FakeGitState;

  constructor(state: FakeGitState) {
    this.state = state;
  }
  changedPaths(): string[] {
    return this.state.changed ?? [];
  }
  readAt(_base: string, path: string): string | undefined {
    return this.state.atBase?.[path];
  }
  commitMessages(): string {
    return this.state.messages ?? '';
  }
  zeroContextDiff(): string {
    return this.state.diff ?? '';
  }
}

/** Disco em memória: o estado atual dos arquivos. */
export class FakeFileReader implements FileReader {
  private readonly now: Record<string, string>;

  constructor(now: Record<string, string>) {
    this.now = now;
  }
  read(path: string): string | undefined {
    return this.now[path];
  }
}
