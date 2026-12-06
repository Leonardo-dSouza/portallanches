import {
  baseUnitCostOn,
  type UnitCostHistoryPoint,
} from '../costs/base-on-date.js';
import { vendorDisplayName } from '../expenses/vendor-display.js';
import type { PrismaClient } from '../generated/prisma/client.js';
import { linkPackageForLine } from './link-unit.js';
import { linkedItemKeys } from './linked-item-keys.js';
import { paidUnitCost, priceAlert } from './price-alert.js';
import { buildHistoryMap } from './prisma-invoice-rows.js';
import type {
  SupplyLastPricesMap,
  SupplyPriceRow,
} from './purchase-records.js';

type RawLink = {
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

type RawInvoiceItem = {
  description: string;
  quantity: { toString(): string };
  unit: string;
  unitPrice: { toString(): string };
  code: string;
  invoice: {
    id: number;
    issuedAt: Date;
    vendorId: number;
    vendor: { nickname: string | null; legalName: string };
  };
};

type RawExpenseItem = {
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

function buildPriceRow(
  meta: {
    source: 'invoice' | 'expense';
    invoiceId: number | null;
    issuedAt: Date;
    vendorName: string;
    productName: string;
    description: string;
    quantity: string;
    unit: string;
    unitPrice: string;
    label: string | null;
    baseQuantity: string;
  },
  baseCost: string | null,
): SupplyPriceRow {
  const alert = priceAlert(meta.unitPrice, meta.baseQuantity, baseCost);
  return {
    source: meta.source,
    invoiceId: meta.invoiceId,
    issuedAt: meta.issuedAt.toISOString(),
    vendorName: meta.vendorName,
    productName: meta.productName,
    description: meta.description,
    quantity: meta.quantity,
    unit: meta.unit,
    unitPrice: meta.unitPrice,
    label: meta.label,
    baseQuantity: meta.baseQuantity,
    paidPerUnit:
      alert?.paidPerUnit ?? paidUnitCost(meta.unitPrice, meta.baseQuantity),
    // Sem base na data não há comparação: base e diferença nulas, nunca um zero que parece preço.
    basePerUnit: alert?.basePerUnit ?? null,
    diffPercent: alert?.diffPercent ?? null,
    above: alert?.above ?? false,
  };
}

/** Embalagem da ligação que vale para a unidade da linha (fardo × lata avulsa). */
function packageOfLine(link: RawLink, lineUnit: string) {
  return linkPackageForLine(
    {
      baseQuantity: link.baseQuantity.toString(),
      label: link.label,
      unit: link.unit,
    },
    lineUnit,
  );
}

function invoiceRowToSupplyPrice(
  item: RawInvoiceItem,
  link: RawLink,
  baseCost: string | null,
): SupplyPriceRow {
  const pkg = packageOfLine(link, item.unit);
  return buildPriceRow(
    {
      source: 'invoice',
      invoiceId: item.invoice.id,
      issuedAt: item.invoice.issuedAt,
      vendorName: vendorDisplayName(item.invoice.vendor),
      productName: link.productName ?? item.description,
      description: item.description,
      quantity: item.quantity.toString(),
      unit: item.unit,
      unitPrice: item.unitPrice.toString(),
      label: pkg.label,
      baseQuantity: pkg.baseQuantity,
    },
    baseCost,
  );
}

function expenseRowToSupplyPrice(
  row: RawExpenseItem,
  supply: { name: string; countUnit: string },
  baseCost: string | null,
): SupplyPriceRow {
  return buildPriceRow(
    {
      source: 'expense',
      invoiceId: null,
      issuedAt: row.expense.createdAt,
      vendorName: row.expense.expenseType.name,
      productName: supply.name,
      description: supply.name,
      quantity: row.typedAmount.toString(),
      unit: row.packageName ?? supply.countUnit,
      unitPrice: row.amount!.toFixed(2),
      label: row.packageName,
      baseQuantity: row.quantity.toString(),
    },
    baseCost,
  );
}

async function findSupplyInvoiceItems(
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
    orderBy: [
      { invoice: { issuedAt: 'desc' } },
      { invoiceId: 'desc' },
      { position: 'asc' },
    ],
    select: {
      description: true,
      quantity: true,
      unit: true,
      unitPrice: true,
      code: true,
      invoice: {
        select: {
          id: true,
          issuedAt: true,
          vendorId: true,
          vendor: { select: { legalName: true, nickname: true } },
        },
      },
    },
  });
}

/**
 * Lista todas as compras do insumo (itens de nota ligados e itens de gasto com valor),
 * mais nova primeiro.
 *
 * @example await listSupplyPrices(prisma, 10)
 */
export async function listSupplyPrices(
  prisma: PrismaClient,
  supplyId: number,
): Promise<SupplyPriceRow[]> {
  const [supply, links, historyRows, expenseRows] = await Promise.all([
    prisma.supply.findUnique({
      where: { id: supplyId },
      select: { name: true, countUnit: true, unitCost: true },
    }),
    prisma.vendorItemLink.findMany({
      where: { supplyId },
      include: { supply: { select: { unitCost: true } } },
    }),
    prisma.supplyCostHistory.findMany({
      where: { supplyId },
      orderBy: { changeSet: { createdAt: 'asc' } },
      select: {
        supplyId: true,
        oldUnitCost: true,
        newUnitCost: true,
        changeSet: { select: { createdAt: true } },
      },
    }),
    prisma.expenseItem.findMany({
      where: {
        supplyId,
        amount: { not: null },
        expense: { canceledAt: null },
      },
      orderBy: [{ expense: { createdAt: 'desc' } }, { id: 'desc' }],
      select: {
        supplyId: true,
        typedAmount: true,
        packageName: true,
        quantity: true,
        amount: true,
        expense: {
          select: {
            createdAt: true,
            expenseType: { select: { name: true } },
          },
        },
      },
    }),
  ]);
  const history = buildHistoryMap(historyRows).get(supplyId) ?? [];
  const currentCost =
    supply?.unitCost?.toString() ??
    links[0]?.supply.unitCost?.toString() ??
    null;
  const linkByKey = new Map(links.map((l) => [`${l.vendorId}|${l.code}`, l]));
  const invoiceItems = await findSupplyInvoiceItems(prisma, links as RawLink[]);
  const rows: SupplyPriceRow[] = [
    ...invoiceItems.map((item) => {
      const link = linkByKey.get(`${item.invoice.vendorId}|${item.code}`)!;
      const baseCost = baseUnitCostOn(
        history,
        currentCost,
        item.invoice.issuedAt,
      );
      return invoiceRowToSupplyPrice(item, link as RawLink, baseCost);
    }),
    ...expenseRows
      .filter((r) => r.amount !== null)
      .map((row) => {
        const baseCost = baseUnitCostOn(
          history,
          currentCost,
          row.expense.createdAt,
        );
        return expenseRowToSupplyPrice(
          row,
          { name: supply?.name ?? '', countUnit: supply?.countUnit ?? '' },
          baseCost,
        );
      }),
  ];
  return rows.sort(
    (a, b) => new Date(b.issuedAt).getTime() - new Date(a.issuedAt).getTime(),
  );
}

interface LastPriceCandidate {
  source: 'invoice' | 'expense';
  issuedAt: Date;
  vendorName: string;
  unitPrice: string;
  baseQuantity: string;
  currentCost: string | null;
}

async function latestFromInvoices(
  prisma: PrismaClient,
): Promise<Map<number, LastPriceCandidate>> {
  const links = await prisma.vendorItemLink.findMany({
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
  const latest = new Map<number, LastPriceCandidate>();
  if (links.length === 0) return latest;
  const linkByKey = new Map(links.map((l) => [`${l.vendorId}|${l.code}`, l]));
  // 2026-11-23: um OR por ligação (198) levava 1,6 s e ~500 MB no Postgres; na produção (teto de 768 MB)
  // o banco caiu 3 vezes nesta rota. O IN é largo; o casamento fornecedor|código fica no laço abaixo.
  const { codes, vendorIds } = linkedItemKeys(links);
  const items = await prisma.purchaseInvoiceItem.findMany({
    where: {
      outsideBusiness: false,
      code: { in: codes },
      invoice: { vendorId: { in: vendorIds }, expense: { canceledAt: null } },
    },
    orderBy: [{ invoice: { issuedAt: 'desc' } }, { invoiceId: 'desc' }],
    select: {
      code: true,
      unit: true,
      unitPrice: true,
      invoice: {
        select: {
          issuedAt: true,
          vendorId: true,
          vendor: { select: { legalName: true, nickname: true } },
        },
      },
    },
  });
  for (const item of items) {
    const link = linkByKey.get(`${item.invoice.vendorId}|${item.code}`);
    if (!link || latest.has(link.supplyId)) continue;
    latest.set(link.supplyId, {
      source: 'invoice',
      issuedAt: item.invoice.issuedAt,
      vendorName: vendorDisplayName(item.invoice.vendor),
      unitPrice: item.unitPrice.toString(),
      baseQuantity: packageOfLine(link, item.unit).baseQuantity,
      currentCost: link.supply.unitCost?.toString() ?? null,
    });
  }
  return latest;
}

async function latestFromExpenses(
  prisma: PrismaClient,
): Promise<Map<number, LastPriceCandidate>> {
  const rows = await prisma.expenseItem.findMany({
    where: { amount: { not: null }, expense: { canceledAt: null } },
    orderBy: [{ expense: { createdAt: 'desc' } }, { id: 'desc' }],
    select: {
      supplyId: true,
      quantity: true,
      amount: true,
      supply: { select: { unitCost: true } },
      expense: {
        select: {
          createdAt: true,
          expenseType: { select: { name: true } },
        },
      },
    },
  });
  const latest = new Map<number, LastPriceCandidate>();
  for (const row of rows) {
    if (latest.has(row.supplyId) || row.amount === null) continue;
    latest.set(row.supplyId, {
      source: 'expense',
      issuedAt: row.expense.createdAt,
      vendorName: row.expense.expenseType.name,
      unitPrice: row.amount.toFixed(2),
      baseQuantity: row.quantity.toString(),
      currentCost: row.supply.unitCost?.toString() ?? null,
    });
  }
  return latest;
}

function pickNewestBySupply(
  a: Map<number, LastPriceCandidate>,
  b: Map<number, LastPriceCandidate>,
): Map<number, LastPriceCandidate> {
  const merged = new Map(a);
  for (const [supplyId, candidate] of b) {
    const prev = merged.get(supplyId);
    if (!prev || candidate.issuedAt.getTime() > prev.issuedAt.getTime()) {
      merged.set(supplyId, candidate);
    }
  }
  return merged;
}

function formatLastPrice(
  candidate: LastPriceCandidate,
  history: UnitCostHistoryPoint[],
) {
  const baseCost = baseUnitCostOn(
    history,
    candidate.currentCost,
    candidate.issuedAt,
  );
  const alert = priceAlert(
    candidate.unitPrice,
    candidate.baseQuantity,
    baseCost,
  );
  return {
    source: candidate.source,
    issuedAt: candidate.issuedAt.toISOString(),
    vendorName: candidate.vendorName,
    paidPerUnit:
      alert?.paidPerUnit ??
      paidUnitCost(candidate.unitPrice, candidate.baseQuantity),
    diffPercent: alert?.diffPercent ?? null,
    above: alert?.above ?? false,
  };
}

/**
 * Lista a compra mais recente de cada insumo (entre nota ligada e item de gasto com valor),
 * para a área Custos. Sem N+1.
 *
 * @example await listLastPrices(prisma)
 */
export async function listLastPrices(
  prisma: PrismaClient,
): Promise<SupplyLastPricesMap> {
  const [fromInvoices, fromExpenses] = await Promise.all([
    latestFromInvoices(prisma),
    latestFromExpenses(prisma),
  ]);
  const latestBySupply = pickNewestBySupply(fromInvoices, fromExpenses);
  if (latestBySupply.size === 0) return {};
  const historyRows = await prisma.supplyCostHistory.findMany({
    where: { supplyId: { in: [...latestBySupply.keys()] } },
    orderBy: { changeSet: { createdAt: 'asc' } },
    select: {
      supplyId: true,
      oldUnitCost: true,
      newUnitCost: true,
      changeSet: { select: { createdAt: true } },
    },
  });
  const histories = buildHistoryMap(historyRows);
  const result: SupplyLastPricesMap = {};
  for (const [supplyId, candidate] of latestBySupply) {
    result[supplyId] = formatLastPrice(
      candidate,
      histories.get(supplyId) ?? [],
    );
  }
  return result;
}
