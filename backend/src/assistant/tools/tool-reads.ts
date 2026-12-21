// Portas estreitas que as ferramentas recebem por construtor: só os campos lidos (o serviço real cabe nelas
// pela forma). Lista de clientes e outros campos com dados pessoais nem chegam ao tipo.
import type { AnalyticsReport } from '../../analytics/analytics-report.js';
import type { ProductCostView } from '../../costs/cost-types.js';
import type { SupplyPriceBoardRow } from '../../purchases/purchase-records.js';
import type { PeriodTotals } from '../../report/period-report.js';
import type { StockItem } from '../../stock/stock-status.js';
import type { SearchableItem } from '../domain/item-search.js';

/** `AnalyticsService.forRange` (o iFood fica fora da Análise, decisão de 23/11). */
export interface AnalyticsReader<Fields extends keyof AnalyticsReport> {
  forRange(from: string, to: string): Promise<Pick<AnalyticsReport, Fields>>;
}

/** `PeriodReportService.forRange`: totais do relatório do período. */
export interface PeriodTotalsReader<Fields extends keyof PeriodTotals> {
  forRange(
    from: string,
    to: string,
  ): Promise<{ from: string; to: string; totals: Pick<PeriodTotals, Fields> }>;
}

export type ProductCostRow = Pick<
  ProductCostView,
  | 'name'
  | 'salePrice'
  | 'cmv'
  | 'cmvComplete'
  | 'cmvPercent'
  | 'profit'
  | 'marginPercent'
  | 'profitTarget'
  | 'belowTarget'
>;

/** `CostService.sheet`: CMV e margem de cada lanche. */
export interface ProductCostsReader {
  sheet(): Promise<{ products: ProductCostRow[] }>;
}

export type StockRow = Pick<
  StockItem,
  | 'supplyId'
  | 'name'
  | 'countUnit'
  | 'quantity'
  | 'minStock'
  | 'nextExpiry'
  | 'flags'
>;

/** `StockService.list`: saldo de cada insumo controlado. */
export interface StockReader {
  list(): Promise<StockRow[]>;
}

/** Preço do quadro sem o cheio riscado (2026-12-19): o assistente lê só o preço pago. */
type PaidBoardPrice = Omit<SupplyPriceBoardRow['last'], 'grossPerUnit'>;

export type PriceBoardRow = Pick<
  SupplyPriceBoardRow,
  | 'supplyId'
  | 'supplyName'
  | 'countUnit'
  | 'spent'
  | 'boughtQuantity'
  | 'averagePerUnit'
  | 'purchaseCount'
> & { last: PaidBoardPrice; cheapest: PaidBoardPrice };

/** `PurchaseService.priceBoard`: preço pago por insumo nas notas do período. */
export interface PriceBoardReader {
  priceBoard(from: string, to: string): Promise<PriceBoardRow[]>;
}

/** Insumo do cadastro com a seção do estoque como categoria (a análise de nomes também acha pela seção). */
export type SupplyItem = SearchableItem & { countUnit: string };

/** Todos os insumos do cadastro, para a análise de nomes das ferramentas de insumo. */
export interface SupplyCatalogReader {
  supplies(): Promise<SupplyItem[]>;
}

/** Todos os produtos do cadastro (ativos e desativados), para a análise de nomes. */
export interface CatalogReader {
  products(): Promise<SearchableItem[]>;
}

/** Dia de negócio da primeira venda não cancelada (o "desde o início"); `null` sem venda. */
export interface FirstSaleReader {
  firstSaleDate(): Promise<string | null>;
}

/** `FiadoQueryService.listOpen`: só o total em aberto de cada cliente é lido. */
export interface OpenFiadoReader {
  listOpen(): Promise<{ openTotal: string }[]>;
}

/** Milésimos → unidades de contagem, para a resposta ler "46 un" e não "46000". */
export const toUnits = (milli: number): number => milli / 1000;
