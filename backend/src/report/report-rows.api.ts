// Leituras públicas do relatório da noite (Bloco 6 da refatoração, 2026-12-14). O fechamento confere a
// gaveta com as mesmas linhas do relatório (card 7), mas não pode injetar a fonte: o ReportModule já
// importa o ClosingModule. Por isso as três consultas ficam aqui como funções sobre o Prisma.
import { fromDbDate } from '../common/db-date.js';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import {
  PAYMENT_PARTS_IN_ORDER,
  toPaymentPart,
} from '../orders/order-rows.api.js';
import type {
  ReportFiadoReceiptRow,
  ReportOrderRow,
  ReportPaymentMethodRow,
} from './report.api.js';

/**
 * Pedidos da noite, cancelados inclusive (marcados em `canceled`).
 *
 * @example await listOrderRows(prisma, 12) // [{ amount: '30.00', type: 'COUNTER', … }]
 */
export async function listOrderRows(
  prisma: PrismaClient,
  closingId: number,
): Promise<ReportOrderRow[]> {
  const rows = await prisma.order.findMany({
    where: { closingId },
    include: { paymentParts: PAYMENT_PARTS_IN_ORDER },
  });
  return rows.map((row) => ({
    amount: row.amount.toFixed(2),
    type: row.type,
    paymentMethodId: row.paymentMethodId,
    paymentMode: row.paymentMode,
    deliveryFee: row.deliveryFee?.toFixed(2) ?? null,
    paymentParts: row.paymentParts.map(toPaymentPart),
    discount: row.discount.toFixed(2),
    ifoodCommissionPercent: row.ifoodCommissionPercent?.toFixed(2) ?? null,
    ...(row.canceledAt && {
      canceled: { dayNumber: row.dayNumber, reason: row.cancelReason },
    }),
  }));
}

/**
 * Todas as formas de pagamento, ativas ou não, na ordem do caixa.
 *
 * @example (await listPaymentMethodRows(prisma)).find((m) => m.isCash)
 */
export function listPaymentMethodRows(
  prisma: PrismaClient,
): Promise<ReportPaymentMethodRow[]> {
  return prisma.paymentMethod.findMany({
    select: {
      id: true,
      name: true,
      sortOrder: true,
      isCardTerminal: true,
      isCash: true,
      isFiado: true,
      isIfood: true,
      active: true,
    },
    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
  });
}

/** O pedido pago de cada recebimento: número, cliente e a noite dele. */
const PAID_ORDER = {
  select: {
    dayNumber: true,
    customerName: true,
    closing: { select: { businessDate: true } },
  },
} as const;

type FiadoReceiptDbRow = Prisma.FiadoPaymentGetPayload<{
  include: { order: typeof PAID_ORDER };
}>;

const toFiadoReceipt = (row: FiadoReceiptDbRow): ReportFiadoReceiptRow => ({
  amount: row.amount.toFixed(2),
  extra: row.extra.toFixed(2),
  paymentMethodId: row.paymentMethodId,
  paymentMode: row.paymentMode,
  orderDayNumber: row.order.dayNumber,
  orderBusinessDate: fromDbDate(row.order.closing.businessDate),
  customerName: row.order.customerName,
});

/**
 * Recebimentos de fiado não estornados da noite, com quem pagou e a noite do pedido.
 *
 * @example await listFiadoReceiptRows(prisma, 12) // [{ amount: '20.00', orderDayNumber: 3, … }]
 */
export async function listFiadoReceiptRows(
  prisma: PrismaClient,
  closingId: number,
): Promise<ReportFiadoReceiptRow[]> {
  const rows = await prisma.fiadoPayment.findMany({
    where: { closingId, canceledAt: null },
    include: { order: PAID_ORDER },
    orderBy: { id: 'asc' },
  });
  return rows.map(toFiadoReceipt);
}
