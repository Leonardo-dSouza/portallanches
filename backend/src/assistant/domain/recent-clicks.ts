/** Duplo clique ou aba que reenvia: o mesmo clique em 10 s devolve a mesma mensagem (risco 8). */
export const REPEATED_CLICK_MS = 10_000;

/**
 * Clique repetido (duplo clique, aba que reenvia) dentro da janela devolve a mesma promessa em vez de abrir outra
 * execução (risco 8). Promessa recusada é esquecida: o clique seguinte tenta de novo.
 *
 * @example const clicks = new RecentClicks<Message>(10_000, Date.now); await clicks.once('1:42:0:mes-2026-11', refine)
 */
export class RecentClicks<T> {
  private readonly started = new Map<
    string,
    { at: number; result: Promise<T> }
  >();

  constructor(
    private readonly windowMs: number,
    private readonly now: () => number,
  ) {}

  once(key: string, start: () => Promise<T>): Promise<T> {
    const at = this.now();
    this.forgetOlderThan(at - this.windowMs);
    const known = this.started.get(key);
    if (known) return known.result;
    const result = start();
    this.started.set(key, { at, result });
    result.catch(() => this.started.delete(key));
    return result;
  }

  private forgetOlderThan(limit: number): void {
    for (const [key, entry] of this.started) {
      if (entry.at <= limit) this.started.delete(key);
    }
  }
}
