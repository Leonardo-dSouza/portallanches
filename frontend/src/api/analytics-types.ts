import type { StaffConsumptionSummary } from './staff-consumption-types';
import type { Money, PaymentMethodTotal } from './types';

/** Números de cabeça de um período (dinheiro como texto com 2 casas, igual à API). */
export interface SalesTotals {
  orders: number;
  revenue: Money;
  averageTicket: Money;
  counter: number;
  deliveries: number;
  deliveryFees: Money;
}

/** Variação % com 1 casa ('12.5', '-3.0'); null quando o período anterior é zero. */
export type PercentChange = string | null;

export interface SalesChanges {
  revenue: PercentChange;
  orders: PercentChange;
  averageTicket: PercentChange;
  deliveries: PercentChange;
}

export interface ProductSales {
  productId: number;
  name: string;
  categoryName: string;
  quantity: number;
  revenue: Money;
}

export interface CategorySales {
  categoryName: string;
  quantity: number;
  revenue: Money;
  /** Itens da categoria, do que mais saiu ao que menos. */
  products: ProductSales[];
}

export interface NeighborhoodSales {
  neighborhood: string;
  deliveries: number;
  revenue: Money;
}

export interface CustomerSales {
  customerId: number;
  name: string;
  orders: number;
  revenue: Money;
}

export interface DaySales {
  businessDate: string;
  orders: number;
  revenue: Money;
  /** Noite sem pedidos válidos (2026-11-08): fica fora das médias por noite aberta. */
  noBusiness?: boolean;
}

export interface WeekdaySales {
  /** 0 = domingo … 6 = sábado. */
  weekday: number;
  nights: number;
  orders: number;
  revenue: Money;
  /** Médias por noite aberta: pedidos com 1 casa ('8.8'), faturamento ao centavo. */
  averageOrders: string;
  averageRevenue: Money;
}

/** Um tipo de gasto (fornecedor, gás, freelancer…) no período. */
export interface ExpenseTypeTotal {
  name: string;
  count: number;
  total: Money;
}

/** Bloco "Gastos por tipo" (2026-12-17): o lançado na aba Gastos das noites do período. */
export interface ExpenseSummary {
  total: Money;
  count: number;
  /** Do maior valor ao menor, até 10 (o total conta todos). */
  byType: ExpenseTypeTotal[];
}

/** `GET /analytics?from&to`: tudo calculado na API (o cliente só formata). */
export interface AnalyticsReport {
  from: string;
  to: string;
  /** Último dia contado: `to`, ou hoje quando o período ainda está em andamento. */
  elapsedTo: string;
  totals: SalesTotals;
  previous: { from: string; to: string; totals: SalesTotals };
  changes: SalesChanges;
  items: { itemsSold: number; ordersWithoutItems: number };
  topProducts: ProductSales[];
  byCategory: CategorySales[];
  topNeighborhoods: NeighborhoodSales[];
  topCustomers: CustomerSales[];
  daily: DaySales[];
  byWeekday: WeekdaySales[];
  byPaymentMethod: PaymentMethodTotal[];
  withoutPaymentMethod: { count: number; total: Money };
  /** Pedidos pagos com mais de uma forma no período (card 2, 2026-11-08). */
  splitOrdersCount: number;
  /** O que falta dos fiados vendidos no período (2026-11-01), fora do faturamento. */
  fiadoToReceive: { count: number; total: Money };
  /** Consumo interno do período (2026-10-23), à parte das vendas. */
  staffConsumption: StaffConsumptionSummary;
  /** Gastos por tipo (2026-12-17), à parte das vendas. */
  expenses: ExpenseSummary;
  /** Descontos do período (card 23, 2026-12-30); ausente na API de antes. */
  discounts?: { count: number; total: Money };
}
