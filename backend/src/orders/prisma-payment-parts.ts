import type { Prisma } from '../generated/prisma/client.js';
import { isSplitPayment, type PaymentPart } from './payment-parts.js';

/**
 * Troca as partes do pedido na mesma transação dele: apaga as que havia e grava as novas só no
 * dividido (uma forma, A pagar e fiado ficam sem linha nenhuma).
 *
 * @example await replacePaymentParts(tx, 7, [pix, dinheiro])
 */
export async function replacePaymentParts(
  tx: Prisma.TransactionClient,
  orderId: number,
  parts: PaymentPart[],
): Promise<void> {
  await tx.orderPaymentPart.deleteMany({ where: { orderId } });
  if (!isSplitPayment({ paymentParts: parts })) return;
  await tx.orderPaymentPart.createMany({
    data: parts.map((part, position) => ({ orderId, ...part, position })),
  });
}
