// Contrato público dos gastos (Bloco 6 da refatoração, 2026-12-14): o que outro módulo pode usar daqui.
// Compras troca as marcas "fora da lanchonete" de uma nota pela porta abaixo, na transação dela; o
// ExpensesModule a liga ao adaptador Prisma, o mesmo que o gasto do Caixa usa.
import type { Prisma } from '../generated/prisma/client.js';
import type { ItemDiscount } from './outside-items.js';

export const OUTSIDE_MARKS_WRITER = Symbol('OUTSIDE_MARKS_WRITER');

/** Marcas dos itens de uma nota: tudo da lanchonete, menos as posições de fora. */
export interface OutsideMarksWriter {
  replace(
    tx: Prisma.TransactionClient,
    items: Prisma.PurchaseInvoiceItemWhereInput,
    positions: number[],
  ): Promise<void>;
  /** Troca os descontos dos itens (2026-12-19) e refaz o custo dos lotes já lançados deles. */
  replaceDiscounts(
    tx: Prisma.TransactionClient,
    items: Prisma.PurchaseInvoiceItemWhereInput,
    discounts: ItemDiscount[],
  ): Promise<void>;
}
