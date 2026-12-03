import type { Prisma } from '../generated/prisma/client.js';
import type { Tx } from './prisma-expense-helpers.js';

/*
 * Lotes nascidos de um gasto (item digitado ou item da nota): o cancelamento estorna o que
 * resta e a restauração devolve (decisão de 2026-12-02 e revisão do mesmo dia).
 */

const expenseLotsOf = (expenseId: number) =>
  [
    { expenseItem: { expenseId } },
    { invoiceItem: { invoice: { expenseId } } },
  ] satisfies Prisma.StockLotWhereInput[];

/**
 * Trava os lotes com saldo do gasto e relê depois da trava. Mesma trava da venda
 * (`prisma-sale-stock.ts`): uma venda ao mesmo tempo não tira do saldo que o estorno zera.
 */
async function lockedLotsWithBalance(tx: Tx, expenseId: number) {
  const where = {
    remaining: { gt: 0 },
    OR: expenseLotsOf(expenseId),
  } satisfies Prisma.StockLotWhereInput;
  const candidates = await tx.stockLot.findMany({
    where,
    select: { id: true },
  });
  if (candidates.length === 0) return [];
  const ids = candidates.map((lot) => lot.id);
  await tx.$queryRaw`SELECT id FROM stock_lots WHERE id = ANY(${ids}) FOR UPDATE`;
  return tx.stockLot.findMany({
    where: { ...where, id: { in: ids } },
    select: { id: true, supplyId: true, remaining: true },
  });
}

/**
 * Cancelar o gasto zera o saldo que ainda resta nos lotes dele (o que já vendeu fica), com um
 * movimento REVERSAL por lote. `at` vira o `reversedAt`: é por ele que a restauração os acha.
 *
 * @example await reverseExpenseLots(tx, 12, user.id, canceledAt);
 */
export async function reverseExpenseLots(
  tx: Tx,
  expenseId: number,
  canceledById: number,
  at: Date,
): Promise<void> {
  for (const lot of await lockedLotsWithBalance(tx, expenseId)) {
    await tx.stockLot.update({
      where: { id: lot.id },
      data: { remaining: 0, reversedAt: at },
    });
    await tx.stockMovement.create({
      data: {
        supplyId: lot.supplyId,
        lotId: lot.id,
        kind: 'REVERSAL',
        quantity: lot.remaining.negated(),
        createdById: canceledById,
      },
    });
  }
}

/**
 * Restaurar o gasto devolve a cada lote o que o cancelamento estornou, numa ENTRY do gasto
 * (revisão de 2026-12-02: o gasto voltava e o estoque não). Só os lotes daquele cancelamento
 * (`reversedAt` = `canceledAt`); um estorno feito antes, à mão no Estoque, fica.
 *
 * @example await restoreExpenseLots(tx, 12, expense.canceledAt, admin.id);
 */
export async function restoreExpenseLots(
  tx: Tx,
  expenseId: number,
  canceledAt: Date,
  restoredById: number,
): Promise<void> {
  const lots = await tx.stockLot.findMany({
    where: { reversedAt: canceledAt, OR: expenseLotsOf(expenseId) },
    select: {
      id: true,
      supplyId: true,
      movements: {
        where: { kind: 'REVERSAL' },
        orderBy: { id: 'desc' },
        take: 1,
        select: { quantity: true },
      },
    },
  });
  for (const lot of lots) {
    const [reversal] = lot.movements;
    if (!reversal) continue;
    const quantity = reversal.quantity.negated();
    await tx.stockLot.update({
      where: { id: lot.id },
      data: { remaining: { increment: quantity }, reversedAt: null },
    });
    await tx.stockMovement.create({
      data: {
        supplyId: lot.supplyId,
        lotId: lot.id,
        kind: 'ENTRY',
        quantity,
        createdById: restoredById,
      },
    });
  }
}
