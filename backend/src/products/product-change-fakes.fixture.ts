// Fake nomeado da porta PRODUCT_CHANGE_WRITER (Bloco 6, 2026-12-14), para Custos e Insumos.
import type { Prisma } from '../generated/prisma/client.js';
import type { ProductChange } from './product-change.js';
import type { ProductChangeWriter } from './products.api.js';

/** Guarda cada troca de preço/ativo, sem tocar na transação. */
export class FakeProductChangeWriter implements ProductChangeWriter {
  readonly changes: {
    productId: number;
    change: ProductChange;
    today: string;
  }[] = [];

  async change(
    _tx: Prisma.TransactionClient,
    productId: number,
    change: ProductChange,
    today: string,
  ): Promise<void> {
    this.changes.push({ productId, change, today });
  }
}
