// Consultas do Prisma para os preços pagos por insumo (prisma-supply-prices.ts) e para o histórico de custo.
// Ficam aqui (refatoração de 2026-12-13) para as funções de lá só montarem as linhas.
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import {
  buildHistoryMap,
  type SupplyHistories,
} from './prisma-invoice-rows.js';

export type RawLink = {
  vendorId: number;
  code: string;
  supplyId: number;
  label: string | null;
  productName: string | null;
  baseQuantity: { toString(): string };
  /** Unidade da linha em que a ligação foi gravada; nulo = qualquer unidade. */
  unit: string | null;
  supply: { unitCost: { toString(): string } | null };
};

export type RawInvoiceItem = {
  description: string;
  quantity: { toString(): string };
  unit: string;
  unitPrice: { toString(): string };
  discount: { toString(): string };
  code: string;
  invoice: {
    id: number;
    issuedAt: Date;
    vendorId: number;
    vendor: { nickname: string | null; legalName: string };
  };
};

export type RawExpenseItem = {
  supplyId: number;
  typedAmount: { toString(): string };
  packageName: string | null;
  quantity: { toString(): string };
  amount: { toFixed(digits: number): string } | null;
  supply?: { unitCost: { toString(): string } | null };
  expense: {
    createdAt: Date;
    expenseType: { name: string };
  };
};

const VENDOR_NAME_SELECT = {
  select: { legalName: true, nickname: true },
} as const;
const EXPENSE_ORIGIN_SELECT = {
  select: { createdAt: true, expenseType: { select: { name: true } } },
} as const;
const PAID_EXPENSE_ITEMS = {
  amount: { not: null },
  expense: { canceledAt: null },
} as const satisfies Prisma.ExpenseItemWhereInput;
const NEWEST_EXPENSE_FIRST = [
  { expense: { createdAt: 'desc' } },
  { id: 'desc' },
] as const satisfies Prisma.ExpenseItemOrderByWithRelationInput[];
const COST_HISTORY_SELECT = {
  supplyId: true,
  oldUnitCost: true,
  newUnitCost: true,
  changeSet: { select: { createdAt: true } },
} as const satisfies Prisma.SupplyCostHistorySelect;

/**
 * Histórico de custo unitário dos insumos pedidos, em ordem cronológica, por insumo.
 *
 * @example (await findSupplyHistories(prisma, [10])).get(10)
 */
export async function findSupplyHistories(
  prisma: PrismaClient,
  supplyIds: number[],
): Promise<SupplyHistories> {
  if (supplyIds.length === 0) return new Map();
  const rows = await prisma.supplyCostHistory.findMany({
    where: { supplyId: { in: supplyIds } },
    orderBy: { changeSet: { createdAt: 'asc' } },
    select: COST_HISTORY_SELECT,
  });
  return buildHistoryMap(rows);
}

function findSupplyExpenseItems(prisma: PrismaClient, supplyId: number) {
  return prisma.expenseItem.findMany({
    where: { supplyId, ...PAID_EXPENSE_ITEMS },
    orderBy: [...NEWEST_EXPENSE_FIRST],
    select: {
      supplyId: true,
      typedAmount: true,
      packageName: true,
      quantity: true,
      amount: true,
      expense: EXPENSE_ORIGIN_SELECT,
    },
  });
}

export type SupplyPriceSources = {
  supply: {
    name: string;
    countUnit: string;
    unitCost: { toString(): string } | null;
  } | null;
  links: RawLink[];
  histories: SupplyHistories;
  expenseRows: RawExpenseItem[];
};

/**
 * O insumo, suas ligações com itens de nota, o histórico de custo e os itens de gasto com valor.
 *
 * @example await findSupplyPriceSources(prisma, 10)
 */
export async function findSupplyPriceSources(
  prisma: PrismaClient,
  supplyId: number,
): Promise<SupplyPriceSources> {
  const [supply, links, histories, expenseRows] = await Promise.all([
    prisma.supply.findUnique({
      where: { id: supplyId },
      select: { name: true, countUnit: true, unitCost: true },
    }),
    prisma.vendorItemLink.findMany({
      where: { supplyId },
      include: { supply: { select: { unitCost: true } } },
    }),
    findSupplyHistories(prisma, [supplyId]),
    findSupplyExpenseItems(prisma, supplyId),
  ]);
  return { supply, links, histories, expenseRows };
}

const NEWEST_INVOICE_LINE_FIRST = [
  { invoice: { issuedAt: 'desc' } },
  { invoiceId: 'desc' },
  { position: 'asc' },
] as const satisfies Prisma.PurchaseInvoiceItemOrderByWithRelationInput[];
const SUPPLY_INVOICE_ITEM_SELECT = {
  description: true,
  quantity: true,
  unit: true,
  unitPrice: true,
  discount: true,
  code: true,
  invoice: {
    select: {
      id: true,
      issuedAt: true,
      vendorId: true,
      vendor: VENDOR_NAME_SELECT,
    },
  },
} as const satisfies Prisma.PurchaseInvoiceItemSelect;

/**
 * Itens de nota (fora os de fora do negócio e os de gasto cancelado) das ligações dadas, mais novo primeiro.
 *
 * @example await findSupplyInvoiceItems(prisma, links)
 */
export async function findSupplyInvoiceItems(
  prisma: PrismaClient,
  links: RawLink[],
): Promise<RawInvoiceItem[]> {
  if (links.length === 0) return [];
  return prisma.purchaseInvoiceItem.findMany({
    where: {
      outsideBusiness: false,
      invoice: { expense: { canceledAt: null } },
      OR: links.map((l) => ({
        code: l.code,
        invoice: { vendorId: l.vendorId, expense: { canceledAt: null } },
      })),
    },
    orderBy: [...NEWEST_INVOICE_LINE_FIRST],
    select: SUPPLY_INVOICE_ITEM_SELECT,
  });
}

/** Todas as ligações fornecedor|código → insumo, com o custo atual do insumo. */
export function findAllItemLinks(prisma: PrismaClient): Promise<RawLink[]> {
  return prisma.vendorItemLink.findMany({
    select: {
      vendorId: true,
      code: true,
      supplyId: true,
      baseQuantity: true,
      label: true,
      productName: true,
      unit: true,
      supply: { select: { unitCost: true } },
    },
  });
}

export type LinkedInvoiceItem = Awaited<
  ReturnType<typeof findLinkedInvoiceItems>
>[number];

/**
 * Itens de nota com código e fornecedor entre os ligados, mais novo primeiro.
 * 2026-11-23: um OR por ligação (198) levava 1,6 s e ~500 MB no Postgres; na produção (teto de 768 MB)
 * o banco caiu 3 vezes nesta rota. O IN é largo; o casamento fornecedor|código fica com quem chama.
 *
 * @example await findLinkedInvoiceItems(prisma, ['123'], [4])
 */
export function findLinkedInvoiceItems(
  prisma: PrismaClient,
  codes: string[],
  vendorIds: number[],
) {
  return prisma.purchaseInvoiceItem.findMany({
    where: {
      outsideBusiness: false,
      code: { in: codes },
      invoice: { vendorId: { in: vendorIds }, expense: { canceledAt: null } },
    },
    orderBy: [{ invoice: { issuedAt: 'desc' } }, { invoiceId: 'desc' }],
    // Desconto por item (2026-12-19): só duas colunas a mais, nada de join (a rota já estourou a memória).
    select: {
      code: true,
      unit: true,
      quantity: true,
      unitPrice: true,
      discount: true,
      invoice: {
        select: { issuedAt: true, vendorId: true, vendor: VENDOR_NAME_SELECT },
      },
    },
  });
}

export type PricedExpenseItem = Awaited<
  ReturnType<typeof findPricedExpenseItems>
>[number];

/** Itens de gasto com valor (gasto não cancelado) de todos os insumos, mais novo primeiro. */
export function findPricedExpenseItems(prisma: PrismaClient) {
  return prisma.expenseItem.findMany({
    where: PAID_EXPENSE_ITEMS,
    orderBy: [...NEWEST_EXPENSE_FIRST],
    select: {
      supplyId: true,
      quantity: true,
      amount: true,
      supply: { select: { unitCost: true } },
      expense: EXPENSE_ORIGIN_SELECT,
    },
  });
}
