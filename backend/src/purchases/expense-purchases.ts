import { fromDbDate, toDbDate } from '../common/db-date.js';
import { toCents } from '../common/money.js';
import { fromMilli, toMilli } from '../common/quantity.js';
import { priceReviewOf } from '../expenses/item-prices.js';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import type {
  ExpensePurchaseItemRow,
  ExpensePurchaseRow,
} from './purchase-records.js';

const EXPENSE_PURCHASE_SELECT = {
  id: true,
  amount: true,
  createdAt: true,
  closing: { select: { businessDate: true } },
  expenseType: { select: { name: true } },
  items: {
    orderBy: { position: 'asc' },
    select: {
      position: true,
      supplyId: true,
      packageName: true,
      quantity: true,
      amount: true,
      expiresOn: true,
      enterStock: true,
      supply: { select: { name: true, countUnit: true } },
    },
  },
} satisfies Prisma.ExpenseSelect;

type RawExpensePurchase = Prisma.ExpenseGetPayload<{
  select: typeof EXPENSE_PURCHASE_SELECT;
}>;

function toItemRow(
  item: RawExpensePurchase['items'][number],
): ExpensePurchaseItemRow {
  return {
    position: item.position,
    supplyId: item.supplyId,
    supplyName: item.supply.name,
    quantity: fromMilli(toMilli(item.quantity.toString())),
    unit: item.supply.countUnit,
    packageName: item.packageName,
    amount: item.amount ? item.amount.toFixed(2) : null,
    expiresOn: item.expiresOn ? fromDbDate(item.expiresOn) : null,
    enterStock: item.enterStock,
  };
}

function toExpensePurchaseRow(row: RawExpensePurchase): ExpensePurchaseRow {
  const items = row.items.map(toItemRow);
  const amount = row.amount.toFixed(2);
  return {
    expenseId: row.id,
    businessDate: fromDbDate(row.closing.businessDate),
    createdAt: row.createdAt.toISOString(),
    vendorLabel: row.expenseType.name,
    amount,
    itemCount: items.length,
    stockItemCount: items.filter((item) => item.enterStock).length,
    priceReview: priceReviewOf(
      items.map((item) => item.amount),
      toCents(amount),
    ),
    items,
  };
}

/**
 * Gastos ativos, sem nota e com pelo menos 1 item cuja noite cai no período (`from`..`to`),
 * ordenados da noite mais recente para a mais antiga e pela hora de criação.
 *
 * @example await listExpensePurchases(prisma, { from: '2026-11-01', to: '2026-11-30' })
 */
export async function listExpensePurchases(
  prisma: PrismaClient,
  range: { from: string; to: string },
): Promise<ExpensePurchaseRow[]> {
  const rows = await prisma.expense.findMany({
    where: {
      canceledAt: null,
      invoice: null,
      items: { some: {} },
      closing: {
        businessDate: {
          gte: toDbDate(range.from),
          lte: toDbDate(range.to),
        },
      },
    },
    orderBy: [{ closing: { businessDate: 'desc' } }, { createdAt: 'desc' }],
    select: EXPENSE_PURCHASE_SELECT,
  });
  return rows.map(toExpensePurchaseRow);
}
