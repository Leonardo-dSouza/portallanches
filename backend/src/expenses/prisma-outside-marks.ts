import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import type { OutsideMarksWriter } from './expenses.api.js';
import type { ItemDiscount } from './outside-items.js';

/**
 * Troca as marcas dos itens de uma nota (2026-10-25): tudo da lanchonete, depois as posições de
 * fora. Usada pelo gasto (Caixa) e por Compras, sempre dentro da transação de quem chama.
 *
 * @example await replaceOutsideMarks(tx, { invoiceId: 12 }, [9, 10])
 */
export async function replaceOutsideMarks(
  tx: Prisma.TransactionClient,
  items: Prisma.PurchaseInvoiceItemWhereInput,
  positions: number[],
): Promise<void> {
  await tx.purchaseInvoiceItem.updateMany({
    where: items,
    data: { outsideBusiness: false },
  });
  await tx.purchaseInvoiceItem.updateMany({
    where: { ...items, position: { in: positions } },
    data: { outsideBusiness: true },
  });
}

/**
 * Troca os descontos dos itens de uma nota (2026-12-19): todos a zero, depois os da lista. Usada
 * pelo gasto (Caixa) e por Compras, dentro da transação de quem chama.
 *
 * @example await replaceItemDiscounts(tx, { invoiceId: 12 }, [{ position: 2, discount: '2.16' }])
 */
export async function replaceItemDiscounts(
  tx: Prisma.TransactionClient,
  items: Prisma.PurchaseInvoiceItemWhereInput,
  discounts: ItemDiscount[],
): Promise<void> {
  await tx.purchaseInvoiceItem.updateMany({
    where: items,
    data: { discount: '0.00' },
  });
  for (const { position, discount } of discounts) {
    await tx.purchaseInvoiceItem.updateMany({
      where: { ...items, position },
      data: { discount },
    });
  }
}

/**
 * A porta `OUTSIDE_MARKS_WRITER` (Bloco 6, 2026-12-14): Compras troca as marcas na transação dela
 * sem importar este adaptador.
 *
 * @example await writer.replace(tx, { invoiceId: 12 }, [9, 10])
 */
@Injectable()
export class PrismaOutsideMarksWriter implements OutsideMarksWriter {
  replace(
    tx: Prisma.TransactionClient,
    items: Prisma.PurchaseInvoiceItemWhereInput,
    positions: number[],
  ): Promise<void> {
    return replaceOutsideMarks(tx, items, positions);
  }
}
