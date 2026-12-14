import type { Prisma } from '../generated/prisma/client.js';
import { nestedItemData } from './order-rows.api.js';
import type { OrderEntry } from './order-pricing.js';

type Tx = Prisma.TransactionClient;

/**
 * Grava as linhas do pedido: cada item com os adicionais como linhas filhas.
 *
 * @example await writeItems(tx, order.id, entries);
 */
export async function writeItems(
  tx: Tx,
  orderId: number,
  entries: OrderEntry[],
): Promise<void> {
  for (const entry of entries)
    await tx.orderItem.create({ data: nestedItemData(entry, { orderId }) });
}
