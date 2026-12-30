import { randomUUID } from 'node:crypto';

/** Quanto tempo uma liberação vale: o bastante para montar a comanda, pouco para esquecer aberta. */
const RELEASE_MINUTES = 10;

/** A liberação do gerente para os descontos de uma comanda aberta. */
export interface DiscountRelease {
  id: string;
  /** O login que pediu: a liberação não serve para outro. */
  userId: number;
  /** O admin dono do código; null quando o próprio admin está logado. */
  managerId: number | null;
  expiresAt: Date;
}

/**
 * As liberações abertas, na memória do servidor: reiniciar só faz o caixa digitar o código de novo.
 *
 * @example releases.open(caixa.id, admin.id, agora).id // '3f0c…'
 */
export class DiscountReleases {
  private readonly byId = new Map<string, DiscountRelease>();

  open(userId: number, managerId: number | null, now: Date): DiscountRelease {
    this.dropExpired(now);
    const expiresAt = new Date(now.getTime() + RELEASE_MINUTES * 60_000);
    const release = { id: randomUUID(), userId, managerId, expiresAt };
    this.byId.set(release.id, release);
    return release;
  }

  /** A liberação ainda válida deste login, ou null. */
  find(id: string | null, userId: number, now: Date): DiscountRelease | null {
    const release = id === null ? undefined : this.byId.get(id);
    if (!release || release.userId !== userId) return null;
    return release.expiresAt > now ? release : null;
  }

  /** Tira a liberação para gastar: dois cliques em Salvar não usam a mesma. */
  take(id: string | null, userId: number, now: Date): DiscountRelease | null {
    const release = this.find(id, userId, now);
    if (release) this.byId.delete(release.id);
    return release;
  }

  /** Devolve a que não foi gasta (o pedido não gravou). */
  putBack(release: DiscountRelease): void {
    this.byId.set(release.id, release);
  }

  private dropExpired(now: Date): void {
    for (const [id, release] of this.byId)
      if (release.expiresAt <= now) this.byId.delete(id);
  }
}
