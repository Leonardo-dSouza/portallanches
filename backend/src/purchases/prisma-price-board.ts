import { vendorDisplayName } from '../expenses/vendor-display.js';
import type { PrismaClient } from '../generated/prisma/client.js';
import { linkPackageForLine } from './link-unit.js';
import { linkedItemKeys } from './linked-item-keys.js';
import { paidPricesOfLine } from './paid-price.js';
import type { IssuedRange, LinkedPurchase } from './purchase-records.js';

const LINK_SELECT = {
  vendorId: true,
  code: true,
  productName: true,
  baseQuantity: true,
  unit: true,
  supply: { select: { id: true, name: true, countUnit: true } },
} as const;

const ITEM_SELECT = {
  code: true,
  description: true,
  position: true,
  unit: true,
  quantity: true,
  unitPrice: true,
  total: true,
  discount: true,
  invoice: {
    select: {
      id: true,
      issuedAt: true,
      vendorId: true,
      vendor: { select: { nickname: true, legalName: true } },
    },
  },
} as const;

const EXPENSE_ITEM_SELECT = {
  position: true,
  quantity: true,
  amount: true,
  supply: { select: { id: true, name: true, countUnit: true } },
  expense: {
    select: {
      id: true,
      createdAt: true,
      expenseTypeId: true,
      expenseType: { select: { name: true } },
    },
  },
} as const;

type LinkRow = {
  vendorId: number;
  code: string;
  productName: string | null;
  baseQuantity: { toString(): string };
  /** Unidade da linha em que a ligação foi gravada; nulo = qualquer unidade. */
  unit: string | null;
  supply: { id: number; name: string; countUnit: string };
};

type ItemRow = {
  code: string;
  description: string;
  position: number;
  unit: string;
  quantity: { toString(): string };
  unitPrice: { toString(): string };
  total: { toString(): string };
  discount: { toString(): string };
  invoice: {
    id: number;
    issuedAt: Date;
    vendorId: number;
    vendor: { nickname: string | null; legalName: string };
  };
};

type ExpenseItemRow = {
  position: number;
  quantity: { toString(): string };
  amount: { toFixed(digits: number): string } | null;
  supply: { id: number; name: string; countUnit: string };
  expense: {
    id: number;
    createdAt: Date;
    expenseTypeId: number;
    expenseType: { name: string };
  };
};

// Fardo × lata avulsa do mesmo código (2026-12-05): a embalagem vale só na unidade da ligação.
const lineBaseQuantity = (link: LinkRow, lineUnit: string): string =>
  linkPackageForLine(
    {
      baseQuantity: link.baseQuantity.toString(),
      label: null,
      unit: link.unit,
    },
    lineUnit,
  ).baseQuantity;

function toLinkedPurchase(item: ItemRow, link: LinkRow): LinkedPurchase {
  return {
    supplyId: link.supply.id,
    supplyName: link.supply.name,
    countUnit: link.supply.countUnit,
    productName: link.productName ?? item.description,
    marketKey: `v${item.invoice.vendorId}`,
    vendorName: vendorDisplayName(item.invoice.vendor),
    purchaseKey: `n${item.invoice.id}`,
    issuedAt: item.invoice.issuedAt,
    position: item.position,
    ...paidPricesOfLine(item),
    baseQuantity: lineBaseQuantity(link, item.unit),
    total: item.total.toString(),
    discount: item.discount.toString(),
  };
}

function expenseItemToLinkedPurchase(row: ExpenseItemRow): LinkedPurchase {
  const amount = row.amount!.toFixed(2);
  return {
    supplyId: row.supply.id,
    supplyName: row.supply.name,
    countUnit: row.supply.countUnit,
    productName: row.supply.name,
    marketKey: `t${row.expense.expenseTypeId}`,
    vendorName: row.expense.expenseType.name,
    purchaseKey: `g${row.expense.id}`,
    issuedAt: row.expense.createdAt,
    position: row.position,
    unitPrice: amount,
    paidUnitPrice: amount,
    // No gasto o valor já é da linha inteira: uma "embalagem" com a quantidade do item.
    quantity: '1',
    baseQuantity: row.quantity.toString(),
    total: amount,
    discount: '0.00',
  };
}

/**
 * Itens de nota do período com código e fornecedor entre os ligados.
 * 2026-11-23: um OR por ligação levava ~500 ms e ~200 MB no Postgres (teto de 768 MB na produção).
 * O IN é largo; o casamento fornecedor|código fica com quem chama.
 */
async function findItemsOfLinks(
  prisma: PrismaClient,
  range: IssuedRange,
  links: LinkRow[],
): Promise<ItemRow[]> {
  const { codes, vendorIds } = linkedItemKeys(links);
  return (await prisma.purchaseInvoiceItem.findMany({
    where: {
      outsideBusiness: false,
      code: { in: codes },
      invoice: {
        issuedAt: { gte: range.from, lt: range.until },
        vendorId: { in: vendorIds },
        expense: { canceledAt: null },
      },
    },
    select: ITEM_SELECT,
  })) as ItemRow[];
}

async function listLinkedInvoiceItems(
  prisma: PrismaClient,
  range: IssuedRange,
): Promise<LinkedPurchase[]> {
  const links = (await prisma.vendorItemLink.findMany({
    select: LINK_SELECT,
  })) as LinkRow[];
  if (links.length === 0) return [];
  const linkByKey = new Map(links.map((l) => [`${l.vendorId}|${l.code}`, l]));
  const items = await findItemsOfLinks(prisma, range, links);
  // O IN da consulta é largo (ver findItemsOfLinks); o casamento fornecedor|código fica aqui.
  return items.flatMap((item) => {
    const link = linkByKey.get(`${item.invoice.vendorId}|${item.code}`);
    return link ? [toLinkedPurchase(item, link)] : [];
  });
}

async function listPricedExpenseItems(
  prisma: PrismaClient,
  range: IssuedRange,
): Promise<LinkedPurchase[]> {
  const rows = (await prisma.expenseItem.findMany({
    where: {
      amount: { not: null },
      expense: {
        canceledAt: null,
        createdAt: { gte: range.from, lt: range.until },
      },
    },
    select: EXPENSE_ITEM_SELECT,
  })) as ExpenseItemRow[];
  return rows.filter((r) => r.amount !== null).map(expenseItemToLinkedPurchase);
}

/**
 * Compras ligadas (notas) e itens de gasto com valor no período, para o quadro de preços:
 * fora da lanchonete e gasto cancelado não entram.
 *
 * @example await listLinkedPurchases(prisma, { from, until })
 */
export async function listLinkedPurchases(
  prisma: PrismaClient,
  range: IssuedRange,
): Promise<LinkedPurchase[]> {
  const [invoicePurchases, expensePurchases] = await Promise.all([
    listLinkedInvoiceItems(prisma, range),
    listPricedExpenseItems(prisma, range),
  ]);
  return [...invoicePurchases, ...expensePurchases];
}
