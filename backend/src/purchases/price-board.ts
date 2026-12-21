import { formatCents, toCents } from '../common/money.js';
import { fromMilli } from '../common/quantity.js';
import { toNeighborhoodKey } from '../delivery/neighborhood-key.js';
import { paidUnitCost, parseToScale } from './price-alert.js';
import type {
  BoardOffer,
  BoardPrice,
  LinkedPurchase,
  PurchaseLine,
  SupplyPriceBoardRow,
  SupplyPriceHistoryRow,
} from './purchase-records.js';

/*
 * Quadro de Compras → Preços → Por insumo (2026-11-18): por insumo, quanto pagou por último, onde
 * saiu mais barato e o último preço de cada marca em cada mercado, do mais recente ao mais antigo
 * (2026-12-02). Tudo por unidade do insumo (preço da nota ÷ quantidade da embalagem da ligação, ou
 * valor do item do gasto ÷ quantidade).
 */

interface PricedPurchase extends LinkedPurchase {
  paidPerUnit: string;
  grossPerUnit: string | null;
}

/** Pago por unidade do insumo pelo preço com desconto; o cheio só quando teve desconto (2026-12-19). */
const pricedOf = (p: LinkedPurchase): PricedPurchase => ({
  ...p,
  paidPerUnit: paidUnitCost(p.paidUnitPrice, p.baseQuantity),
  grossPerUnit:
    p.paidUnitPrice === p.unitPrice
      ? null
      : paidUnitCost(p.unitPrice, p.baseQuantity),
});

/** Quanto saiu do caixa na linha: o total da nota menos o desconto do item. */
const paidCentsOf = (p: LinkedPurchase): number =>
  toCents(p.total) - toCents(p.discount);

/**
 * Mais recente primeiro: data da compra, chave da compra e, na mesma compra, a última linha.
 * Sem a linha, duas linhas da mesma compra ficavam na ordem do banco e o "pagou por último" variava.
 */
const newestFirst = (a: LinkedPurchase, b: LinkedPurchase) =>
  b.issuedAt.getTime() - a.issuedAt.getTime() ||
  b.purchaseKey.localeCompare(a.purchaseKey, undefined, { numeric: true }) ||
  b.position - a.position;

/** Mais barato primeiro; no empate, a compra mais recente. */
const cheapestFirst = (a: PricedPurchase, b: PricedPurchase) =>
  Number(a.paidPerUnit) - Number(b.paidPerUnit) || newestFirst(a, b);

function groupBy<T>(items: T[], keyOf: (item: T) => string): T[][] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return [...groups.values()];
}

/** Compras distintas: linhas repetidas da mesma nota ou gasto contam uma vez. */
const purchaseCountOf = (purchases: LinkedPurchase[]) =>
  new Set(purchases.map((p) => p.purchaseKey)).size;

const toBoardPrice = (p: PricedPurchase): BoardPrice => ({
  productName: p.productName,
  vendorName: p.vendorName,
  paidPerUnit: p.paidPerUnit,
  grossPerUnit: p.grossPerUnit,
  issuedAt: p.issuedAt.toISOString(),
});

/**
 * Compras de cada oferta (marca + mercado/fornecedor), a mais nova primeiro. A marca junta o nome
 * sem acento e sem maiúscula; mercado de nota (`v*`) e fornecedor de gasto (`t*`) não se juntam.
 * Como as compras já vêm da mais nova para a mais antiga, as ofertas saem nessa ordem também.
 */
const offerGroupsOf = (purchases: PricedPurchase[]): PricedPurchase[][] =>
  groupBy(
    purchases,
    (p) => `${toNeighborhoodKey(p.productName)}|${p.marketKey}`,
  );

/** O mais barato entre o último preço de cada oferta; no empate, o mais recente. */
function cheapestOf(groups: PricedPurchase[][]): PricedPurchase {
  return groups.map((group) => group[0]).sort(cheapestFirst)[0];
}

function offersOf(
  groups: PricedPurchase[][],
  cheapest: PricedPurchase,
): BoardOffer[] {
  return groups.map((group) => ({
    ...toBoardPrice(group[0]),
    purchaseCount: purchaseCountOf(group),
    cheapest: group[0] === cheapest,
  }));
}

/** Unidades do insumo na linha, em milésimos: embalagens (4 casas) × unidades da embalagem (3), meio sobe. */
const unitsMilliOf = (p: LinkedPurchase): bigint =>
  (parseToScale(p.quantity, 4) * parseToScale(p.baseQuantity, 3) + 5_000n) /
  10_000n;

/** Quanto do insumo foi comprado no período e o preço médio pago por unidade (gasto ÷ unidades). */
function averageOf(
  purchases: LinkedPurchase[],
  spentCents: number,
): Pick<SupplyPriceBoardRow, 'boughtQuantity' | 'averagePerUnit'> {
  const milli = purchases.reduce((sum, p) => sum + unitsMilliOf(p), 0n);
  const boughtQuantity = fromMilli(Number(milli));
  if (milli === 0n) return { boughtQuantity, averagePerUnit: null };
  const averagePerUnit = paidUnitCost(formatCents(spentCents), boughtQuantity);
  return { boughtQuantity, averagePerUnit };
}

function boardRowOf(purchases: PricedPurchase[]): SupplyPriceBoardRow {
  const [last] = purchases;
  const spentCents = purchases.reduce((sum, p) => sum + paidCentsOf(p), 0);
  const groups = offerGroupsOf(purchases);
  const cheapest = cheapestOf(groups);
  return {
    supplyId: last.supplyId,
    supplyName: last.supplyName,
    countUnit: last.countUnit,
    last: toBoardPrice(last),
    cheapest: toBoardPrice(cheapest),
    spent: formatCents(spentCents),
    ...averageOf(purchases, spentCents),
    purchaseCount: purchaseCountOf(purchases),
    offers: offersOf(groups, cheapest),
  };
}

/** Compras de cada insumo, da mais nova à mais antiga, com o preço por unidade. */
const pricedBySupply = (purchases: LinkedPurchase[]): PricedPurchase[][] =>
  groupBy([...purchases].sort(newestFirst).map(pricedOf), (p) =>
    String(p.supplyId),
  );

const bySupplyName = (a: SupplyPriceBoardRow, b: SupplyPriceBoardRow) =>
  a.supplyName.localeCompare(b.supplyName, 'pt-BR');

const toPurchaseLine = (p: PricedPurchase): PurchaseLine => ({
  ...toBoardPrice(p),
  purchaseKey: p.purchaseKey,
  quantity: fromMilli(Number(unitsMilliOf(p))),
});

const historyRowOf = (purchases: PricedPurchase[]): SupplyPriceHistoryRow => ({
  ...boardRowOf(purchases),
  lowest: toBoardPrice([...purchases].sort(cheapestFirst)[0]),
  lines: purchases.map(toPurchaseLine),
});

/**
 * Monta o quadro por insumo a partir das compras do período; insumos em ordem de nome.
 *
 * @example buildPriceBoard(purchases)[0].cheapest // { productName: 'Bacon Seara kg', vendorName: 'Assaí', … }
 */
export function buildPriceBoard(
  purchases: LinkedPurchase[],
): SupplyPriceBoardRow[] {
  return pricedBySupply(purchases).map(boardRowOf).sort(bySupplyName);
}

/**
 * O quadro com cada compra do período e o menor preço pago ("últimas 2 compras", "onde foi mais barato").
 *
 * @example buildPriceHistory(purchases)[0].lowest // { paidPerUnit: '30', vendorName: 'Assaí', … }
 */
export function buildPriceHistory(
  purchases: LinkedPurchase[],
): SupplyPriceHistoryRow[] {
  return pricedBySupply(purchases).map(historyRowOf).sort(bySupplyName);
}
