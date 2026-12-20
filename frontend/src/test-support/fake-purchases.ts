import { ApiError, type HttpMethod } from '../api/api-client';
import type { ExpenseInvoiceDetail } from '../api/invoice-types';
import { centsToMoney, moneyToCents } from '../api/money';
import {
  calculateInvoiceSplit,
  derivedBusinessDiscount,
  itemsWithDiscounts,
  savedItemDiscounts,
  type ItemDiscount,
} from '../purchases/outside-items';
import type {
  ExpensePurchaseRow,
  ItemSupplyLink,
  OutsideItemsResult,
  ProductPriceSummary,
  ProductPurchase,
  PurchaseInvoiceRow,
  SupplyLastPricesMap,
  SupplyPriceRecord,
  VendorSummary,
  LinkProduct,
  SupplyPriceBoardRow,
} from '../api/purchase-types';

/** O que a aba Compras do fake devolve (o backend é quem filtra o período e agrega). */
export class FakePurchaseData {
  invoices: PurchaseInvoiceRow[] = [];
  expensePurchases: ExpensePurchaseRow[] = [];
  products: ProductPriceSummary[] = [];
  /** Histórico por produto, na chave `vendorId|código`. */
  history: Record<string, ProductPurchase[]> = {};
  vendors: VendorSummary[] = [];
  /** Ligações de itens salvas no fake, na chave `vendorId|código`. */
  links: Record<string, ItemSupplyLink> = {};
  /** Resposta do `GET /purchases/supplies/price-board`. */
  priceBoard: SupplyPriceBoardRow[] = [];
  /** Histórico de preços pagos por insumo. */
  supplyPrices: Record<number, SupplyPriceRecord[]> = {};
  /** Último preço pago de cada insumo. */
  lastPrices: SupplyLastPricesMap = {};
  /** Recusa do `PUT /purchases/item-links` (422), para testar o aviso de falha. */
  linkSaveRefusal: string | null = null;
  /** Insumos sem baixa na venda: a ligação salva com eles volta com `deductOnSale` falso. */
  countOnlySupplyIds: number[] = [];
}

function renamed(
  data: FakePurchaseData,
  id: number,
  body: Record<string, unknown>,
): VendorSummary {
  const vendor = data.vendors.find((v) => v.id === id);
  if (!vendor)
    throw new ApiError(404, 'Registro não encontrado para a operação pedida');
  const updated = {
    ...vendor,
    nickname: (body.nickname as string | null) ?? null,
  };
  data.vendors = data.vendors.map((v) => (v.id === id ? updated : v));
  return updated;
}

const outsideCents = (detail: ExpenseInvoiceDetail, outside: Set<number>) =>
  detail.items
    .filter((item) => outside.has(item.position))
    .reduce((sum, item) => sum + moneyToCents(item.total), 0);

function netCentsOf(
  detail: ExpenseInvoiceDetail,
  outside: Set<number>,
  businessDiscount?: string,
): number {
  const gross = outsideCents(detail, outside);
  const discountCents = moneyToCents(detail.discount ?? '0.00');
  const businessDiscountCents = moneyToCents(
    businessDiscount ?? detail.businessDiscount ?? detail.discount ?? '0.00',
  );
  return calculateInvoiceSplit({
    amountDueCents: 0,
    outsideGrossCents: gross,
    discountCents,
    businessDiscountCents,
  }).outsideNetCents;
}

/**
 * Marcar os itens de fora em Compras, como o backend: troca as marcas da nota e recalcula o
 * gasto pela diferença (2026-10-25).
 */
function markedOutside(
  details: Record<number, ExpenseInvoiceDetail>,
  invoiceId: number,
  body: Record<string, unknown>,
): OutsideItemsResult {
  const detail = details[invoiceId];
  if (!detail)
    throw new ApiError(404, `Nota fiscal ${invoiceId} não encontrada`);
  const next = new Set(body.positions as number[]);
  const before = new Set(
    detail.items.filter((i) => i.outsideBusiness).map((i) => i.position),
  );
  // Como o backend (2026-12-19): lista troca os descontos dos itens; ausente mantém os gravados.
  const discounts =
    (body.itemDiscounts as ItemDiscount[] | undefined) ??
    savedItemDiscounts(detail.items);
  const businessDiscount = derivedBusinessDiscount(
    detail.items,
    [...next],
    discounts,
    detail.discount,
  );
  const beforeNet = netCentsOf(detail, before, detail.businessDiscount);
  const afterNet = netCentsOf(detail, next, businessDiscount);
  const cents = moneyToCents(detail.expenseAmount) + beforeNet - afterNet;
  if (cents <= 0)
    throw new ApiError(
      422,
      `O gasto #${detail.expenseId} ficaria com R$ ${(cents / 100).toFixed(2)}: esperado valor maior que zero; ajuste o gasto no Caixa antes`,
    );
  const expenseAmount = centsToMoney(cents);
  details[invoiceId] = {
    ...detail,
    expenseAmount,
    businessDiscount,
    items: itemsWithDiscounts(detail.items, discounts).map((i) => ({
      ...i,
      outsideBusiness: next.has(i.position),
    })),
  };
  const { expenseId } = detail;
  return { invoiceId, expenseId, expenseAmount, outsideItemCount: next.size };
}

/** Os itens das notas do mercado com este código: a ligação vale para todos eles. */
function itemsWithCode(data: FakePurchaseData, vendorId: number, code: string) {
  return data.invoices
    .filter((inv) => inv.vendorId === vendorId)
    .flatMap((inv) => inv.items ?? [])
    .filter((item) => item.code === code);
}

function saveLink(data: FakePurchaseData, body: Record<string, unknown>) {
  if (data.linkSaveRefusal) throw new ApiError(422, data.linkSaveRefusal);
  const vendorId = Number(body.vendorId);
  const code = String(body.code);
  const supplyId = Number(body.supplyId);
  const baseQuantity = String(body.baseQuantity);
  const label = (body.label as string | null) ?? null;
  const link: ItemSupplyLink = {
    supplyId,
    supplyName: `Insumo ${supplyId}`,
    baseQuantity,
    label,
    productName: (body.productName as string | undefined) ?? null,
    deductOnSale: !data.countOnlySupplyIds.includes(supplyId),
  };
  data.links[`${vendorId}|${code}`] = link;
  for (const item of itemsWithCode(data, vendorId, code)) item.link = link;
  return link;
}

/** Como o backend: produtos distintos por insumo, por nome. */
function linkProductsOf(data: FakePurchaseData): LinkProduct[] {
  const seen = new Map<string, LinkProduct>();
  for (const { supplyId, productName } of Object.values(data.links)) {
    if (productName)
      seen.set(`${supplyId}|${productName}`, { supplyId, productName });
  }
  return [...seen.values()].sort((a, b) =>
    a.productName.localeCompare(b.productName),
  );
}

function removeLink(data: FakePurchaseData, vendorId: number, code: string) {
  delete data.links[`${vendorId}|${code}`];
  for (const item of itemsWithCode(data, vendorId, code)) {
    item.link = null;
    item.alert = null;
  }
}

type PurchaseRead = (data: FakePurchaseData) => unknown;

/** Leituras de caminho fixo que vêm antes das ligações (nenhuma cruza com as outras rotas). */
const LINK_AND_PRICE_READS = new Map<string, PurchaseRead>([
  ['/purchases/supplies/last-prices', (data) => data.lastPrices],
  ['/purchases/item-links/products', linkProductsOf],
  ['/purchases/supplies/price-board', (data) => data.priceBoard],
]);

/** As listas do período (o fake não filtra pelas datas). */
const PERIOD_READS = new Map<string, PurchaseRead>([
  ['/purchases/invoices', (data) => data.invoices],
  ['/purchases/expense-purchases', (data) => data.expensePurchases],
  ['/purchases/products', (data) => data.products],
  ['/purchases/vendors', (data) => data.vendors],
]);

const SUPPLY_PRICES = /^\/purchases\/supplies\/(\d+)\/prices$/;

function removeLinkAt(data: FakePurchaseData, path: string) {
  const [, , , rawVendor, rawCode] = path.split('/');
  return removeLink(data, Number(rawVendor), rawCode);
}

/** Notas e mercados: itens de fora, apelido, listas do período e o histórico do produto. */
function fakeInvoiceRoute(
  data: FakePurchaseData,
  method: HttpMethod,
  path: string,
  query: string,
  body: Record<string, unknown>,
  details: Record<number, ExpenseInvoiceDetail>,
): unknown {
  const id = Number(path.split('/')[3]);
  if (path.endsWith('/outside-items')) return markedOutside(details, id, body);
  if (method === 'PUT') return renamed(data, id, body);
  const periodRead = PERIOD_READS.get(path);
  if (periodRead) return periodRead(data);
  const params = new URLSearchParams(query);
  return data.history[`${params.get('vendorId')}|${params.get('code')}`] ?? [];
}

/**
 * `/purchases/*` do fake, como o backend: notas, preços, histórico do produto, mercados e a
 * marcação dos itens de fora (que mexe na nota guardada em `details`).
 *
 * @example fakePurchaseRoute(api.purchases, 'GET', '/purchases/products', 'from=…&to=…', {}, {})
 */
export function fakePurchaseRoute(
  data: FakePurchaseData,
  method: HttpMethod,
  path: string,
  query: string,
  body: Record<string, unknown>,
  details: Record<number, ExpenseInvoiceDetail>,
): unknown {
  const read = LINK_AND_PRICE_READS.get(path);
  if (read) return read(data);
  const supplyMatch = SUPPLY_PRICES.exec(path);
  if (supplyMatch) return data.supplyPrices[Number(supplyMatch[1])] ?? [];
  if (method === 'PUT' && path === '/purchases/item-links')
    return saveLink(data, body);
  if (method === 'DELETE' && path.startsWith('/purchases/item-links/'))
    return removeLinkAt(data, path);
  return fakeInvoiceRoute(data, method, path, query, body, details);
}
