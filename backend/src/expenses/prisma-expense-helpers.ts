import { ConflictException } from '@nestjs/common';
import { fromDbDate } from '../common/db-date.js';
import { toCents } from '../common/money.js';
import { fromMilli, toMilli } from '../common/quantity.js';
import { Prisma } from '../generated/prisma/client.js';
import type { PlannedInvoiceStockLot } from '../purchases/invoice-stock-entry.js';
import { unitCostFromPaid } from '../stock/entry-cost.js';
import { createEntryLot } from '../stock/prisma-stock.repository.js';
import type {
  AttachedInvoice,
  ExpenseInvoiceChange,
  ExpenseInvoiceSummary,
  ExpenseItemRecord,
  ExpenseRecord,
  ResolvedExpenseItem,
} from './expense-repository.js';
import { priceReviewOf } from './item-prices.js';
import { replaceOutsideMarks } from './prisma-outside-marks.js';
import { cnpjRootOf, vendorDisplayName } from './vendor-display.js';

export type Tx = Prisma.TransactionClient;

export const WITH_DETAILS = {
  invoice: {
    select: {
      id: true,
      issuedAt: true,
      amountDue: true,
      paymentLabel: true,
      stockEnteredAt: true,
      discount: true,
      businessDiscount: true,
      vendor: { select: { legalName: true, nickname: true } },
      _count: { select: { items: true } },
      items: {
        select: { position: true, total: true, outsideBusiness: true },
      },
    },
  },
  items: {
    orderBy: { position: 'asc' },
    include: {
      supply: { select: { name: true, countUnit: true } },
    },
  },
} satisfies Prisma.ExpenseInclude;

export type ExpenseRow = Prisma.ExpenseGetPayload<{
  include: typeof WITH_DETAILS;
}>;

const toDbDate = (key: string | null) =>
  key === null ? null : new Date(`${key}T00:00:00Z`);

function toSummary(
  invoice: NonNullable<ExpenseRow['invoice']>,
): ExpenseInvoiceSummary {
  const outsideItems = invoice.items.filter((item) => item.outsideBusiness);
  const gross = outsideItems.reduce(
    (sum, item) => sum.plus(item.total),
    new Prisma.Decimal(0),
  );
  const outsideDiscount =
    outsideItems.length > 0
      ? invoice.discount.minus(invoice.businessDiscount)
      : new Prisma.Decimal(0);
  return {
    id: invoice.id,
    vendorName: vendorDisplayName(invoice.vendor),
    issuedAt: invoice.issuedAt.toISOString(),
    itemCount: invoice._count.items,
    outsideItemCount: outsideItems.length,
    outsideTotal: gross.minus(outsideDiscount).toFixed(2),
    amountDue: invoice.amountDue.toFixed(2),
    paymentLabel: invoice.paymentLabel,
    stockEnteredAt: invoice.stockEnteredAt?.toISOString() ?? null,
  };
}

function toItemRecord(row: ExpenseRow['items'][number]): ExpenseItemRecord {
  return {
    id: row.id,
    position: row.position,
    supplyId: row.supplyId,
    supplyName: row.supply.name,
    countUnit: row.supply.countUnit,
    typedAmount: fromMilli(toMilli(row.typedAmount.toString())),
    packageName: row.packageName,
    quantity: fromMilli(toMilli(row.quantity.toString())),
    amount: row.amount ? row.amount.toFixed(2) : null,
    expiresOn: row.expiresOn && fromDbDate(row.expiresOn),
    enterStock: row.enterStock,
  };
}

export function toExpenseRecord(row: ExpenseRow): ExpenseRecord {
  const items = row.items.map(toItemRecord);
  const amount = row.amount.toFixed(2);
  return {
    id: row.id,
    closingId: row.closingId,
    createdById: row.createdById,
    expenseTypeId: row.expenseTypeId,
    description: row.description,
    amount,
    invoice: row.invoice && toSummary(row.invoice),
    items,
    priceReview: priceReviewOf(
      items.map((i) => i.amount),
      toCents(amount),
    ),
    canceledAt: row.canceledAt,
    canceledById: row.canceledById,
    invoiceDiscount: row.invoice?.discount.toFixed(2),
    invoiceItems: row.invoice?.items.map((item) => ({
      position: item.position,
      total: item.total.toFixed(2),
      outsideBusiness: item.outsideBusiness,
    })),
  };
}

/**
 * Nota com os itens (os de fora da lanchonete marcados) e o mercado (achado pela raiz do CNPJ
 * ou criado com a razão social).
 */
export function invoiceCreate({
  invoice,
  outsidePositions,
  businessDiscount,
}: AttachedInvoice): Prisma.PurchaseInvoiceCreateWithoutExpenseInput {
  const { issuerName, items, ...fields } = invoice;
  const cnpjRoot = cnpjRootOf(invoice.issuerCnpj);
  const outside = new Set(outsidePositions);
  return {
    ...fields,
    businessDiscount,
    vendor: {
      connectOrCreate: {
        where: { cnpjRoot },
        create: { cnpjRoot, legalName: issuerName },
      },
    },
    items: {
      create: items.map((item) => ({
        ...item,
        outsideBusiness: outside.has(item.position),
      })),
    },
  };
}

function lotUnitCostOf(item: ResolvedExpenseItem): string | null {
  return item.amount !== null
    ? unitCostFromPaid(item.amount, item.quantity)
    : null;
}

export async function createItemAndLot(
  tx: Tx,
  expenseId: number,
  item: ResolvedExpenseItem,
  userId: number,
): Promise<void> {
  const created = await tx.expenseItem.create({
    data: {
      expenseId,
      position: item.position,
      supplyId: item.supplyId,
      typedAmount: item.typedAmount,
      packageName: item.packageName,
      quantity: item.quantity,
      amount: item.amount,
      expiresOn: toDbDate(item.expiresOn),
      enterStock: item.enterStock,
    },
    select: { id: true },
  });
  if (!item.enterStock) return;
  await createEntryLot(tx, {
    supplyId: item.supplyId,
    quantity: item.quantity,
    expiresOn: item.expiresOn,
    createdById: userId,
    unitCost: lotUnitCostOf(item),
    expenseItemId: created.id,
  });
}

export async function syncItemsOnUpdate(
  tx: Tx,
  expenseId: number,
  items: ResolvedExpenseItem[],
  userId: number,
): Promise<void> {
  const entered = await tx.expenseItem.findMany({
    where: { expenseId, enterStock: true },
    select: { id: true, position: true },
  });
  const enteredByPos = new Map(entered.map((e) => [e.position, e.id]));
  await tx.expenseItem.deleteMany({ where: { expenseId, enterStock: false } });
  for (const item of items) {
    const existingId = enteredByPos.get(item.position);
    if (existingId !== undefined) {
      await tx.expenseItem.update({
        where: { id: existingId },
        data: { amount: item.amount },
      });
      await tx.stockLot.updateMany({
        where: { expenseItemId: existingId },
        data: { unitCost: lotUnitCostOf(item) },
      });
    } else {
      await createItemAndLot(tx, expenseId, item, userId);
    }
  }
}

export async function reverseExpenseLots(
  tx: Tx,
  expenseId: number,
  canceledById: number,
  at: Date,
): Promise<void> {
  const where = {
    remaining: { gt: 0 },
    OR: [
      { expenseItem: { expenseId } },
      { invoiceItem: { invoice: { expenseId } } },
    ],
  } satisfies Prisma.StockLotWhereInput;
  const candidates = await tx.stockLot.findMany({
    where,
    select: { id: true },
  });
  if (candidates.length === 0) return;
  // Mesma trava da venda (`prisma-sale-stock.ts`): uma venda ao mesmo tempo não tira do saldo
  // que o estorno está zerando; o saldo é relido depois da trava.
  const ids = candidates.map((lot) => lot.id);
  await tx.$queryRaw`SELECT id FROM stock_lots WHERE id = ANY(${ids}) FOR UPDATE`;
  const lots = await tx.stockLot.findMany({
    where: { ...where, id: { in: ids } },
    select: { id: true, supplyId: true, remaining: true },
  });
  for (const lot of lots) {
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

export async function enterInvoiceLots(
  tx: Tx,
  expenseId: number,
  lots: PlannedInvoiceStockLot[],
  userId: number,
): Promise<void> {
  if (lots.length === 0) return;
  const marked = await tx.purchaseInvoice.updateMany({
    where: { expenseId, stockEnteredAt: null },
    data: { stockEnteredAt: new Date(), stockEnteredById: userId },
  });
  if (marked.count === 0) {
    throw new ConflictException(
      `Nota fiscal do gasto #${expenseId} já foi lançada no estoque`,
    );
  }
  const invoice = await tx.purchaseInvoice.findUniqueOrThrow({
    where: { expenseId },
    select: { items: { select: { id: true, position: true } } },
  });
  const itemByPos = new Map(invoice.items.map((i) => [i.position, i.id]));
  for (const lot of lots) {
    await createEntryLot(tx, {
      supplyId: lot.supplyId,
      quantity: lot.quantity,
      expiresOn: lot.expiresOn,
      createdById: userId,
      unitCost: lot.unitCost,
      invoiceItemId: itemByPos.get(lot.position) ?? null,
    });
  }
}

export async function applyInvoiceChange(
  tx: Tx,
  expenseId: number,
  change: ExpenseInvoiceChange,
): Promise<void> {
  if (change.kind === 'keep') {
    // Desconto da lanchonete editado com a nota mantida (2026-11-08, card 3).
    if (change.businessDiscount !== undefined) {
      await tx.purchaseInvoice.update({
        where: { expenseId },
        data: { businessDiscount: change.businessDiscount },
      });
    }
    if (change.outsidePositions) {
      await replaceOutsideMarks(
        tx,
        { invoice: { expenseId } },
        change.outsidePositions,
      );
    }
    return;
  }
  await tx.purchaseInvoice.deleteMany({ where: { expenseId } });
  if (change.kind === 'attach') {
    await tx.purchaseInvoice.create({
      data: {
        ...invoiceCreate(change),
        expense: { connect: { id: expenseId } },
      },
    });
  }
}
