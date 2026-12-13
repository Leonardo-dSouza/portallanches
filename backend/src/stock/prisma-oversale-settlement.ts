import { fromMilli, toMilli } from '../common/quantity.js';
import type { Prisma } from '../generated/prisma/client.js';
import { settleOversales } from './oversale.js';
import { takeSaleFromLot } from './prisma-sale-stock.js';

type Tx = Prisma.TransactionClient;

interface EntryLot {
  lotId: number;
  supplyId: number;
  quantityMilli: number;
  userId: number;
}

const PENDING_SELECT = {
  id: true,
  orderId: true,
  staffConsumptionId: true,
  quantity: true,
} as const satisfies Prisma.StockOversaleSelect;

type PendingOversaleRow = Prisma.StockOversaleGetPayload<{
  select: typeof PENDING_SELECT;
}> & { milli: number };

/** Vendas do insumo que passaram do saldo, da mais antiga para a mais nova, em milésimos. */
async function findPendingOversales(
  tx: Tx,
  supplyId: number,
): Promise<PendingOversaleRow[]> {
  const rows = await tx.stockOversale.findMany({
    where: { supplyId },
    orderBy: { id: 'asc' },
    select: PENDING_SELECT,
  });
  return rows.map((r) => ({ ...r, milli: toMilli(r.quantity.toString()) }));
}

/**
 * A entrada desconta as vendas que passaram do saldo (decisão do usuário, 2026-10-09): cada
 * pendência vira a baixa do pedido (ou do consumo) no lote novo (editar/apagar devolve a esse lote).
 *
 * @example await settleOversalesWithEntry(tx, { lotId: 14, supplyId: 30, quantityMilli: 12000, userId: 1 });
 */
export async function settleOversalesWithEntry(
  tx: Tx,
  entry: EntryLot,
): Promise<void> {
  const { supplyId, userId } = entry;
  const pending = await findPendingOversales(tx, supplyId);
  for (const cover of settleOversales(pending, entry.quantityMilli)) {
    const { orderId, staffConsumptionId } = cover;
    const sale = { orderId, staffConsumptionId, userId, supplyId };
    await takeSaleFromLot(tx, sale, { lotId: entry.lotId, milli: cover.milli });
    await (cover.leftMilli === 0
      ? tx.stockOversale.delete({ where: { id: cover.id } })
      : tx.stockOversale.update({
          where: { id: cover.id },
          data: { quantity: fromMilli(cover.leftMilli) },
        }));
  }
}
