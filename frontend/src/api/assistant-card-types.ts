// Cartões e opções das respostas do assistente (espelho de backend/src/assistant/contracts/answer-parts.ts).
// O backend monta tudo; a tela só mostra e devolve o id da opção clicada.
import type { SupplyForecast } from './assistant-types';

export interface ItemRef {
  id: number;
  name: string;
  category: string;
  active: boolean;
}

/** Período do cartão (datas AAAA-MM-DD e o rótulo, ex.: "últimas 4 semanas"). */
export interface PeriodLabel {
  from: string;
  to: string;
  label: string;
  clamped: boolean;
}

/** Passo do rastro que gerou o cartão. */
export interface CardSource {
  runId: number;
  stepIndex: number;
}

export type ItemKind = 'PRODUCT' | 'SUPPLY';

export type AnswerOption =
  | {
      id: string;
      kind: 'period';
      label: string;
      period: { de: string; ate: string };
      /** "Esta semana", "Últimas 4 semanas", mês corrente: o rótulo ganha as datas quando o botão envelhece. */
      relative: boolean;
      createdOn: string;
    }
  | { id: 'custom'; kind: 'custom_period'; label: string }
  | {
      id: string;
      kind: 'include';
      label: string;
      productIds: number[];
      /** Ausente = produto (opções gravadas antes da Etapa 1.6). */
      itemKind?: ItemKind;
    }
  | {
      id: string;
      kind: 'remember_alias';
      label: string;
      alias: string;
      itemKind: ItemKind;
      itemIds: number[];
    };

export interface SalesTotal {
  quantity: number;
  revenue: string;
}

export type ProductSalesRow = ItemRef & SalesTotal;

export interface ComboLine {
  productId: number;
  quantity: number;
  combos: string[];
}

export interface MonthRow {
  /** AAAA-MM */
  month: string;
  revenue: string;
  orders: number;
  byPayment: { method: string; total: string }[];
  ifoodGross: string;
}

export interface MonthTotal {
  revenue: string;
  orders: number;
}

export interface StockFlags {
  expired: boolean;
  expiringSoon: boolean;
  belowMin: boolean;
  outOfStock: boolean;
  oversold: boolean;
}

export interface StockCardRow {
  supplyId: number;
  name: string;
  countUnit: string;
  tracked: boolean;
  quantity: string | null;
  minStock: string | null;
  nextExpiry: string | null;
  flags: StockFlags;
}

/** Texto que veio da nota (SEFAZ): sempre mostrado como texto, nunca HTML. */
export interface ThirdPartyText {
  produto: string;
  fornecedor: string;
}

export interface PaidLine {
  paidPerUnit: string;
  issuedAt: string;
  textoDeTerceiro: ThirdPartyText;
}

export interface SupplyPriceRow {
  supplyId: number;
  supplyName: string;
  countUnit: string;
  last: PaidLine;
  cheapest: PaidLine;
  /** Menor preço pago em qualquer compra do período; ausente nos cartões da Etapa 1.5. */
  lowest?: PaidLine;
  spent: string;
  boughtQuantity: string;
  averagePerUnit: string | null;
  purchaseCount: number;
}

export type PurchaseEntry = PaidLine & { quantity: string };

export interface SupplyPurchasesRow {
  supplyId: number;
  supplyName: string;
  countUnit: string;
  lowest: PaidLine;
  purchases: PurchaseEntry[];
}

export interface NeighborhoodRow {
  neighborhood: string;
  deliveries: number;
  revenue: string;
}

export interface DailyRow {
  businessDate: string;
  weekday: string;
  orders: number;
  revenue: string;
}

export interface RankedProductRow {
  name: string;
  categoryName: string;
  quantity: number;
  revenue: string;
}

export interface CategoryRow {
  categoryName: string;
  quantity: number;
  revenue: string;
}

export interface WeekdayRow {
  weekday: string;
  nights: number;
  orders: number;
  revenue: string;
  averageOrders: string;
  averageRevenue: string;
}

export interface SalesFigures {
  orders: number;
  revenue: string;
  averageTicket: string;
  counter: number;
  deliveries: number;
  deliveryFees: string;
}

export interface ExpenseTypeRow {
  name: string;
  count: number;
  total: string;
}

export interface ProductCostLine {
  id: number;
  name: string;
  salePrice: string | null;
  cmv: string;
  cmvComplete: boolean;
  cmvPercent: string | null;
  profit: string | null;
  marginPercent: string | null;
  profitTarget: string | null;
  belowTarget: boolean;
}

export interface SupplyConsumptionRow {
  supplyId: number;
  supplyName: string;
  countUnit: string;
  total: number;
  openNights: number;
}

export type CalcOperation =
  'soma' | 'subtracao' | 'media' | 'percentual' | 'razao';

export interface CalcTerm {
  rotulo: string;
  valor: string;
  sinal: '+' | '-';
}

export type CalcUnit = 'reais' | 'quantidade';

export type CardBody =
  | {
      kind: 'product_sales';
      query: string | null;
      period: PeriodLabel;
      rows: ProductSalesRow[];
      total: SalesTotal;
      ifood: SalesTotal | null;
      inCombos: ComboLine[];
      similarCount: number;
      leftOut: ItemRef[];
      suggestions: ItemRef[];
    }
  | {
      kind: 'monthly_sales';
      rows: MonthRow[];
      total: MonthTotal;
      closedMonthsAverage: MonthTotal | null;
      averagedMonths: string[];
      clamped: boolean;
    }
  | { kind: 'stock'; rows: StockCardRow[]; leftOut: ItemRef[] }
  | { kind: 'forecast'; rows: SupplyForecast[] }
  | { kind: 'supply_prices'; period: PeriodLabel; rows: SupplyPriceRow[] }
  | {
      kind: 'supply_consumption';
      period: PeriodLabel;
      rows: SupplyConsumptionRow[];
    }
  | {
      kind: 'calculation';
      operation: CalcOperation;
      unit: CalcUnit;
      terms: CalcTerm[];
      result: string;
      expression: string;
    }
  | {
      kind: 'supply_purchases';
      period: PeriodLabel;
      rows: SupplyPurchasesRow[];
    }
  | { kind: 'supply_not_found'; query: string; suggestions: ItemRef[] }
  | {
      kind: 'neighborhood_sales';
      period: PeriodLabel;
      rows: NeighborhoodRow[];
      deliveries: number;
    }
  | {
      kind: 'daily_sales';
      period: PeriodLabel;
      rows: DailyRow[];
      total: MonthTotal;
    }
  | { kind: 'product_ranking'; period: PeriodLabel; rows: RankedProductRow[] }
  | { kind: 'category_sales'; period: PeriodLabel; rows: CategoryRow[] }
  | { kind: 'weekday_sales'; period: PeriodLabel; rows: WeekdayRow[] }
  | {
      kind: 'sales_summary';
      period: PeriodLabel;
      totals: SalesFigures;
      previous: { from: string; to: string; totals: SalesFigures };
      changePercent: {
        revenue: string | null;
        orders: string | null;
        averageTicket: string | null;
        deliveries: string | null;
      };
      ifood: { orders: number; gross: string; commission: string; net: string };
    }
  | {
      kind: 'expenses';
      period: PeriodLabel;
      rows: ExpenseTypeRow[];
      total: { count: number; total: string };
      motoboy: { dailyRates: string; deliveryFees: string; totalCost: string };
    }
  | {
      kind: 'product_costs';
      query: string | null;
      onlyBelowTarget: boolean;
      rows: ProductCostLine[];
      similarCount: number;
    };

/** Cartão gravado com a resposta. `v` ou `kind` desconhecido: a tela mostra o texto da mensagem. */
export type AnswerCard = CardBody & {
  v: number;
  options: AnswerOption[];
  source: CardSource | null;
};
