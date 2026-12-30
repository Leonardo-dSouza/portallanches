import type { OrderEntry } from '../orders/order-pricing.js';
import type { ClosingOrderRow } from '../report/report.api.js';

export const ANALYTICS_SOURCE = Symbol('ANALYTICS_SOURCE');

/** Linha vendida com nome, categoria e preço copiados no pedido (os da época da venda). */
export interface AnalyticsItemRow {
  productId: number;
  productName: string;
  /** Número no cardápio da época: só lanches têm (bebidas, açaí e adicionais, não). */
  menuNumber: number | null;
  categoryName: string;
  quantity: number;
  unitPrice: string;
  /** Desconto da linha inteira (2026-12-30); ausente = nenhum. */
  discount?: string;
}

/** Pedido com o que a análise precisa além dos totais: bairro, cliente e itens. */
export interface AnalyticsOrderRow extends ClosingOrderRow {
  /** Bairro da entrega; null no balcão e nos importados. */
  neighborhood: string | null;
  customerId: number | null;
  customerName: string | null;
  /** Vazio nos pedidos importados da planilha histórica (só tinham o valor). */
  items: AnalyticsItemRow[];
}

/** Categoria do cadastro e a posição dela no cardápio (a ordem das vendas por categoria). */
export interface CategoryOrderRow {
  name: string;
  sortOrder: number;
}

/** Consumo interno (2026-10-23): quem consumiu e os itens com o CMV da época. */
export interface AnalyticsStaffConsumptionRow {
  consumerName: string;
  /** Nome normalizado: a mesma pessoa com grafias diferentes soma junto. */
  consumerKey: string;
  items: OrderEntry[];
}

/** Um fiado vendido no período e o que já foi pago dele em qualquer noite (2026-11-01). */
export interface AnalyticsFiadoBalanceRow {
  amount: string;
  paid: string;
}

/** Um gasto da aba Gastos (2026-12-17), com o tipo do cadastro; os cancelados não vêm. */
export interface AnalyticsExpenseRow {
  typeId: number;
  typeName: string;
  amount: string;
}

/** Leituras da análise; implementado sobre o Prisma. */
export interface AnalyticsSource {
  listOrders(closingIds: number[]): Promise<AnalyticsOrderRow[]>;
  listCategoryOrder(): Promise<CategoryOrderRow[]>;
  /** Os fiados não cancelados vendidos nos fechamentos. */
  listFiadoBalances(closingIds: number[]): Promise<AnalyticsFiadoBalanceRow[]>;
  /** Na ordem do lançamento (o mais antigo primeiro). */
  listStaffConsumptions(
    closingIds: number[],
  ): Promise<AnalyticsStaffConsumptionRow[]>;
  /** Os gastos não cancelados das noites. */
  listExpenses(closingIds: number[]): Promise<AnalyticsExpenseRow[]>;
}
