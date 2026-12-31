import {
  baseUnitCostOn,
  type UnitCostHistoryPoint,
} from '../costs/base-on-date.js';
import { fromDbDate } from '../common/db-date.js';
import { vendorDisplayName } from '../expenses/vendor-display.js';
import type { Prisma } from '../generated/prisma/client.js';
import { linkPackageForLine } from './link-unit.js';
import { paidPricesOfLine } from './paid-price.js';
import { priceAlert, type PriceAlert } from './price-alert.js';
import type {
  ItemSupplyLink,
  PurchaseInvoiceItemRow,
  PurchaseInvoiceRow,
} from './purchase-records.js';

export interface EnrichedLink {
  supplyId: number;
  supplyName: string;
  baseQuantity: string;
  label: string | null;
  productName: string | null;
  /** Unidade da linha em que a ligação foi gravada; nulo = qualquer unidade. */
  unit: string | null;
  unitCost: string | null;
  deductOnSale: boolean;
}

export type LinksByCode = Map<string, EnrichedLink>;
export type SupplyHistories = Map<number, UnitCostHistoryPoint[]>;

export interface RawInvoiceRow {
  id: number;
  expenseId: number;
  vendorId: number;
  number: number | null;
  series: number | null;
  issuedAt: Date;
  amountDue: Prisma.Decimal;
  stockEnteredAt: Date | null;
  stockEnteredBy: { name: string } | null;
  vendor: { nickname: string | null; legalName: string };
  expense: {
    amount: Prisma.Decimal;
    closing: { businessDate: Date };
  };
  items: {
    id: number;
    position: number;
    code: string;
    description: string;
    quantity: Prisma.Decimal;
    unit: string;
    unitPrice: Prisma.Decimal;
    discount: Prisma.Decimal;
    total: Prisma.Decimal;
    outsideBusiness: boolean;
  }[];
}

/** Ligação como vem do banco, com o insumo ligado. */
export interface RawItemLink {
  vendorId: number;
  code: string;
  baseQuantity: Prisma.Decimal;
  label: string | null;
  productName: string | null;
  unit: string | null;
  supply: {
    id: number;
    name: string;
    unitCost: Prisma.Decimal | null;
    deductOnSale: boolean;
  };
}

function toEnrichedLink(link: RawItemLink): EnrichedLink {
  return {
    supplyId: link.supply.id,
    supplyName: link.supply.name,
    baseQuantity: link.baseQuantity.toString(),
    label: link.label,
    productName: link.productName,
    unit: link.unit,
    unitCost: link.supply.unitCost ? link.supply.unitCost.toString() : null,
    deductOnSale: link.supply.deductOnSale,
  };
}

/** Mapeia links de itens por chave `vendorId|code`. */
export function buildLinksMap(links: RawItemLink[]): LinksByCode {
  const map: LinksByCode = new Map();
  for (const link of links) {
    map.set(`${link.vendorId}|${link.code}`, toEnrichedLink(link));
  }
  return map;
}

/** Mapeia histórico de custo unitário por supplyId em ordem cronológica. */
export function buildHistoryMap(
  histories: {
    supplyId: number;
    oldUnitCost: Prisma.Decimal | null;
    newUnitCost: Prisma.Decimal | null;
    changeSet: { createdAt: Date };
  }[],
): SupplyHistories {
  const map: SupplyHistories = new Map();
  for (const h of histories) {
    const list = map.get(h.supplyId) ?? [];
    list.push({
      createdAt: h.changeSet.createdAt,
      oldUnitCost: h.oldUnitCost ? h.oldUnitCost.toString() : null,
      newUnitCost: h.newUnitCost ? h.newUnitCost.toString() : null,
    });
    map.set(h.supplyId, list);
  }
  return map;
}

function buildItemAlert(
  item: { paidUnitPrice: string; outsideBusiness: boolean },
  issuedAt: Date,
  link: EnrichedLink | null,
  histories: SupplyHistories,
): PriceAlert | null {
  if (item.outsideBusiness || !link) return null;
  const history = histories.get(link.supplyId) ?? [];
  const baseCost = baseUnitCostOn(history, link.unitCost, issuedAt);
  return priceAlert(item.paidUnitPrice, link.baseQuantity, baseCost);
}

/** A ligação com a embalagem que vale para a unidade desta linha (fardo × avulso). */
function linkForLine(
  link: EnrichedLink | null,
  lineUnit: string,
): EnrichedLink | null {
  return link ? { ...link, ...linkPackageForLine(link, lineUnit) } : null;
}

/** O que é igual para todas as linhas de uma nota. */
interface InvoiceLineContext {
  vendorId: number;
  issuedAt: Date;
  links: LinksByCode;
  histories: SupplyHistories;
}

function toItemSupplyLink(link: EnrichedLink | null): ItemSupplyLink | null {
  if (!link) return null;
  return {
    supplyId: link.supplyId,
    supplyName: link.supplyName,
    baseQuantity: link.baseQuantity,
    label: link.label,
    productName: link.productName,
    deductOnSale: link.deductOnSale,
    unit: link.unit,
  };
}

/** Preços da linha em texto (unitário pago com o desconto, 2026-12-19) e se é de fora. */
function pricedLineOf(item: RawInvoiceRow['items'][number]) {
  return {
    ...paidPricesOfLine(item),
    total: item.total.toFixed(2),
    discount: item.discount.toFixed(2),
    outsideBusiness: item.outsideBusiness,
  };
}

function buildInvoiceItemRow(
  item: RawInvoiceRow['items'][number],
  context: InvoiceLineContext,
): PurchaseInvoiceItemRow {
  const saved = context.links.get(`${context.vendorId}|${item.code}`) ?? null;
  const linkData = linkForLine(saved, item.unit);
  const priced = pricedLineOf(item);
  return {
    id: item.id,
    position: item.position,
    code: item.code,
    description: item.description,
    unit: item.unit,
    ...priced,
    link: toItemSupplyLink(linkData),
    alert: buildItemAlert(
      priced,
      context.issuedAt,
      linkData,
      context.histories,
    ),
  };
}

/** Cabeçalho da nota na tela: tudo menos os itens e as contagens. */
function invoiceHeaderOf(row: RawInvoiceRow) {
  return {
    id: row.id,
    expenseId: row.expenseId,
    vendorId: row.vendorId,
    vendorName: vendorDisplayName(row.vendor),
    number: row.number,
    series: row.series,
    issuedAt: row.issuedAt.toISOString(),
    amountDue: row.amountDue.toFixed(2),
    expenseAmount: row.expense.amount.toFixed(2),
    businessDate: fromDbDate(row.expense.closing.businessDate),
    stockEnteredAt: row.stockEnteredAt
      ? row.stockEnteredAt.toISOString()
      : null,
    stockEnteredByName: row.stockEnteredBy?.name ?? null,
  };
}

/**
 * Converte a linha do banco na estrutura da tela de notas com alertas de preço e estoque.
 *
 * @example toInvoiceRowWithAlerts(row, links, histories)
 */
export function toInvoiceRowWithAlerts(
  row: RawInvoiceRow,
  links: LinksByCode,
  histories: SupplyHistories,
): PurchaseInvoiceRow {
  const context = {
    vendorId: row.vendorId,
    issuedAt: row.issuedAt,
    links,
    histories,
  };
  const items = row.items.map((item) => buildInvoiceItemRow(item, context));
  return {
    ...invoiceHeaderOf(row),
    itemCount: items.length,
    outsideItemCount: items.filter((i) => i.outsideBusiness).length,
    aboveBaseCount: items.filter(
      (i) => !i.outsideBusiness && i.alert?.above === true,
    ).length,
    items,
  };
}
