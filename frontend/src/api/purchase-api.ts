import type { ApiClient } from './api-client';
import type {
  ExpensePurchaseRow,
  ItemLinkInput,
  LinkProduct,
  OutsideItemsResult,
  ProductKey,
  ProductPriceSummary,
  ProductPurchase,
  PurchaseInvoiceRow,
  SupplyLastPricesMap,
  SupplyPriceBoardRow,
  SupplyPriceRecord,
  VendorSummary,
} from './purchase-types';
import type { ItemDiscount } from './invoice-types';
import type { DateRange } from './types';

/** Aba Compras (só admin): tudo pelo período da emissão da nota e ligações a insumos. */
export interface PurchaseApi {
  invoices(range: DateRange): Promise<PurchaseInvoiceRow[]>;
  /** Gastos ativos, sem nota e com itens no período. */
  expensePurchases(range: DateRange): Promise<ExpensePurchaseRow[]>;
  products(range: DateRange): Promise<ProductPriceSummary[]>;
  productHistory(
    product: ProductKey,
    range: DateRange,
  ): Promise<ProductPurchase[]>;
  vendors(range: DateRange): Promise<VendorSummary[]>;
  /** null tira o apelido. */
  renameVendor(id: number, nickname: string | null): Promise<unknown>;
  /** Itens da nota fora da lanchonete (2026-10-25) e descontos dos itens (2026-12-19); o gasto da noite é recalculado. */
  markOutsideItems(
    invoiceId: number,
    positions: number[],
    itemDiscounts?: ItemDiscount[],
  ): Promise<OutsideItemsResult>;
  /** Liga ou substitui a ligação de item da nota fiscal a um insumo do estoque. */
  saveItemLink(link: ItemLinkInput): Promise<unknown>;
  /** Produtos com a marca já usados por insumo (sugestão do "Ligar a insumo"). */
  linkProducts(): Promise<LinkProduct[]>;
  /** Quadro Por insumo do período: último pago, mais barato e as marcas por mercado. */
  priceBoard(range: DateRange): Promise<SupplyPriceBoardRow[]>;
  /** Remove a ligação de um item da nota fiscal ao estoque. */
  deleteItemLink(vendorId: number, code: string): Promise<void>;
  /** Histórico de preços pagos nas compras ligadas a um insumo. */
  supplyPrices(supplyId: number): Promise<SupplyPriceRecord[]>;
  /** Último preço pago de cada insumo com compra ligada. */
  lastPrices(): Promise<SupplyLastPricesMap>;
}

const periodQuery = ({ from, to }: DateRange) => `from=${from}&to=${to}`;

type PeriodCalls = Pick<
  PurchaseApi,
  | 'invoices'
  | 'expensePurchases'
  | 'products'
  | 'productHistory'
  | 'vendors'
  | 'priceBoard'
>;

/** As leituras pelo período da emissão da nota. */
function periodCalls(api: ApiClient): PeriodCalls {
  return {
    invoices: (range) =>
      api.request('GET', `/purchases/invoices?${periodQuery(range)}`),
    expensePurchases: (range) =>
      api.request('GET', `/purchases/expense-purchases?${periodQuery(range)}`),
    products: (range) =>
      api.request('GET', `/purchases/products?${periodQuery(range)}`),
    productHistory: ({ vendorId, code }, range) => {
      const product = new URLSearchParams({ vendorId: String(vendorId), code });
      return api.request(
        'GET',
        `/purchases/products/history?${product}&${periodQuery(range)}`,
      );
    },
    vendors: (range) =>
      api.request('GET', `/purchases/vendors?${periodQuery(range)}`),
    priceBoard: (range) =>
      api.request(
        'GET',
        `/purchases/supplies/price-board?${periodQuery(range)}`,
      ),
  };
}

/** @example await createPurchaseApi(api).products({ from: '2026-10-01', to: '2026-10-31' }) */
export function createPurchaseApi(api: ApiClient): PurchaseApi {
  return {
    ...periodCalls(api),
    renameVendor: (id, nickname) =>
      api.request('PUT', `/purchases/vendors/${id}`, { nickname }),
    markOutsideItems: (invoiceId, positions, itemDiscounts) =>
      api.request('PUT', `/purchases/invoices/${invoiceId}/outside-items`, {
        positions,
        ...(itemDiscounts !== undefined ? { itemDiscounts } : {}),
      }),
    saveItemLink: (link) => api.request('PUT', '/purchases/item-links', link),
    linkProducts: () => api.request('GET', '/purchases/item-links/products'),
    deleteItemLink: (vendorId, code) =>
      api.request('DELETE', `/purchases/item-links/${vendorId}/${code}`),
    supplyPrices: (supplyId) =>
      api.request('GET', `/purchases/supplies/${supplyId}/prices`),
    lastPrices: () => api.request('GET', '/purchases/supplies/last-prices'),
  };
}
