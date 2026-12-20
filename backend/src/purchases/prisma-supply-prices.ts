import {
  baseUnitCostOn,
  type UnitCostHistoryPoint,
} from '../costs/base-on-date.js';
import { vendorDisplayName } from '../expenses/vendor-display.js';
import type { PrismaClient } from '../generated/prisma/client.js';
import { linkPackageForLine } from './link-unit.js';
import { linkedItemKeys } from './linked-item-keys.js';
import { paidPricesOfLine } from './paid-price.js';
import { paidUnitCost, priceAlert } from './price-alert.js';
import {
  findAllItemLinks,
  findLinkedInvoiceItems,
  findPricedExpenseItems,
  findSupplyHistories,
  findSupplyInvoiceItems,
  findSupplyPriceSources,
  type LinkedInvoiceItem,
  type PricedExpenseItem,
  type RawExpenseItem,
  type RawInvoiceItem,
  type RawLink,
  type SupplyPriceSources,
} from './prisma-supply-price-queries.js';
import type {
  SupplyLastPricesMap,
  SupplyPriceRow,
} from './purchase-records.js';

/** Linha de compra antes da comparação com a base: a data ainda é `Date`; `paidUnitPrice` com desconto. */
type PriceRowMeta = Omit<
  SupplyPriceRow,
  | 'issuedAt'
  | 'paidPerUnit'
  | 'grossPerUnit'
  | 'basePerUnit'
  | 'diffPercent'
  | 'above'
> & { issuedAt: Date; paidUnitPrice: string };

/** Pago por unidade sem o desconto do item, só quando teve desconto (2026-12-19). */
function grossPerUnitOf(
  unitPrice: string,
  paidUnitPrice: string,
  baseQuantity: string,
): string | null {
  if (paidUnitPrice === unitPrice) return null;
  return paidUnitCost(unitPrice, baseQuantity);
}

/** Custo base do insumo numa data (histórico + custo atual). */
type BaseCostOn = (date: Date) => string | null;

function buildPriceRow(
  meta: PriceRowMeta,
  baseCost: string | null,
): SupplyPriceRow {
  const { paidUnitPrice, ...fields } = meta;
  const alert = priceAlert(paidUnitPrice, meta.baseQuantity, baseCost);
  return {
    ...fields,
    issuedAt: meta.issuedAt.toISOString(),
    paidPerUnit:
      alert?.paidPerUnit ?? paidUnitCost(paidUnitPrice, meta.baseQuantity),
    grossPerUnit: grossPerUnitOf(
      meta.unitPrice,
      paidUnitPrice,
      meta.baseQuantity,
    ),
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

const linkKey = (vendorId: number, code: string): string =>
  `${vendorId}|${code}`;

const linksByKey = (links: RawLink[]): Map<string, RawLink> =>
  new Map(links.map((link) => [linkKey(link.vendorId, link.code), link]));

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
      unit: item.unit,
      ...paidPricesOfLine(item),
      label: pkg.label,
      baseQuantity: pkg.baseQuantity,
    },
    baseCost,
  );
}

function expenseRowToSupplyPrice(
  row: RawExpenseItem & { amount: { toFixed(digits: number): string } },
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
      unitPrice: row.amount.toFixed(2),
      paidUnitPrice: row.amount.toFixed(2),
      label: row.packageName,
      baseQuantity: row.quantity.toString(),
    },
    baseCost,
  );
}

function invoicePriceRows(
  items: RawInvoiceItem[],
  links: RawLink[],
  baseOn: BaseCostOn,
): SupplyPriceRow[] {
  const byKey = linksByKey(links);
  return items.flatMap((item) => {
    const link = byKey.get(linkKey(item.invoice.vendorId, item.code));
    if (!link) return [];
    const baseCost = baseOn(item.invoice.issuedAt);
    return [invoiceRowToSupplyPrice(item, link, baseCost)];
  });
}

function expensePriceRows(sources: SupplyPriceSources, baseOn: BaseCostOn) {
  const supply = {
    name: sources.supply?.name ?? '',
    countUnit: sources.supply?.countUnit ?? '',
  };
  return sources.expenseRows.flatMap((row) => {
    const { amount } = row;
    if (amount === null) return [];
    const baseCost = baseOn(row.expense.createdAt);
    return [expenseRowToSupplyPrice({ ...row, amount }, supply, baseCost)];
  });
}

const newestFirst = (a: SupplyPriceRow, b: SupplyPriceRow): number =>
  new Date(b.issuedAt).getTime() - new Date(a.issuedAt).getTime();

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
  const sources = await findSupplyPriceSources(prisma, supplyId);
  const history = sources.histories.get(supplyId) ?? [];
  const currentCost =
    sources.supply?.unitCost?.toString() ??
    sources.links[0]?.supply.unitCost?.toString() ??
    null;
  const baseOn: BaseCostOn = (date) =>
    baseUnitCostOn(history, currentCost, date);
  const invoiceItems = await findSupplyInvoiceItems(prisma, sources.links);
  const rows = [
    ...invoicePriceRows(invoiceItems, sources.links, baseOn),
    ...expensePriceRows(sources, baseOn),
  ];
  return rows.sort(newestFirst);
}

interface LastPriceCandidate {
  source: 'invoice' | 'expense';
  issuedAt: Date;
  vendorName: string;
  unitPrice: string;
  paidUnitPrice: string;
  baseQuantity: string;
  currentCost: string | null;
}

function invoiceCandidate(
  item: LinkedInvoiceItem,
  link: RawLink,
): LastPriceCandidate {
  return {
    source: 'invoice',
    issuedAt: item.invoice.issuedAt,
    vendorName: vendorDisplayName(item.invoice.vendor),
    unitPrice: item.unitPrice.toString(),
    paidUnitPrice: paidPricesOfLine(item).paidUnitPrice,
    baseQuantity: packageOfLine(link, item.unit).baseQuantity,
    currentCost: link.supply.unitCost?.toString() ?? null,
  };
}

/** O primeiro item de cada insumo é o mais novo: a consulta vem ordenada. */
function newestInvoicePricePerSupply(
  items: LinkedInvoiceItem[],
  links: RawLink[],
): Map<number, LastPriceCandidate> {
  const byKey = linksByKey(links);
  const latest = new Map<number, LastPriceCandidate>();
  for (const item of items) {
    const link = byKey.get(linkKey(item.invoice.vendorId, item.code));
    if (!link || latest.has(link.supplyId)) continue;
    latest.set(link.supplyId, invoiceCandidate(item, link));
  }
  return latest;
}

async function latestFromInvoices(
  prisma: PrismaClient,
): Promise<Map<number, LastPriceCandidate>> {
  const links = await findAllItemLinks(prisma);
  if (links.length === 0) return new Map();
  // O IN largo da consulta (2026-11-23, ver findLinkedInvoiceItems) traz itens de outras ligações;
  // o casamento fornecedor|código fica no newestInvoicePricePerSupply.
  const { codes, vendorIds } = linkedItemKeys(links);
  const items = await findLinkedInvoiceItems(prisma, codes, vendorIds);
  return newestInvoicePricePerSupply(items, links);
}

function expenseCandidate(
  row: PricedExpenseItem,
  amount: { toFixed(digits: number): string },
): LastPriceCandidate {
  return {
    source: 'expense',
    issuedAt: row.expense.createdAt,
    vendorName: row.expense.expenseType.name,
    unitPrice: amount.toFixed(2),
    paidUnitPrice: amount.toFixed(2),
    baseQuantity: row.quantity.toString(),
    currentCost: row.supply.unitCost?.toString() ?? null,
  };
}

async function latestFromExpenses(
  prisma: PrismaClient,
): Promise<Map<number, LastPriceCandidate>> {
  const rows = await findPricedExpenseItems(prisma);
  const latest = new Map<number, LastPriceCandidate>();
  for (const row of rows) {
    if (latest.has(row.supplyId) || row.amount === null) continue;
    latest.set(row.supplyId, expenseCandidate(row, row.amount));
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
  const { unitPrice, paidUnitPrice, baseQuantity } = candidate;
  const alert = priceAlert(paidUnitPrice, baseQuantity, baseCost);
  return {
    source: candidate.source,
    issuedAt: candidate.issuedAt.toISOString(),
    vendorName: candidate.vendorName,
    paidPerUnit:
      alert?.paidPerUnit ?? paidUnitCost(paidUnitPrice, baseQuantity),
    grossPerUnit: grossPerUnitOf(unitPrice, paidUnitPrice, baseQuantity),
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
  const histories = await findSupplyHistories(prisma, [
    ...latestBySupply.keys(),
  ]);
  const result: SupplyLastPricesMap = {};
  for (const [supplyId, candidate] of latestBySupply) {
    result[supplyId] = formatLastPrice(
      candidate,
      histories.get(supplyId) ?? [],
    );
  }
  return result;
}
