// Cartões de exemplo da Etapa 1.6 (Análise, Custos e Compras), com nomes sintéticos.
import type { AnswerCard, PaidLine } from '../api/assistant-card-types';
import type { CardOf } from '../assistant/cards/card-props';
import { PERIOD_OPTIONS } from './fake-assistant-cards';

const LAST_FOUR_WEEKS = {
  from: '2026-11-19',
  to: '2026-12-16',
  label: 'últimas 4 semanas',
  clamped: false,
};

const saved = {
  v: 1,
  options: PERIOD_OPTIONS,
  source: { runId: 20, stepIndex: 1 },
};

const paidAt = (
  paidPerUnit: string,
  issuedAt: string,
  fornecedor: string,
): PaidLine => ({
  paidPerUnit,
  issuedAt,
  textoDeTerceiro: { produto: 'QJO MUSS PC', fornecedor },
});

export const NEIGHBORHOOD_CARD: CardOf<'neighborhood_sales'> = {
  ...saved,
  kind: 'neighborhood_sales',
  period: LAST_FOUR_WEEKS,
  rows: [{ neighborhood: 'Centro', deliveries: 7, revenue: '350.00' }],
  deliveries: 10,
};

export const DAILY_CARD: CardOf<'daily_sales'> = {
  ...saved,
  kind: 'daily_sales',
  period: LAST_FOUR_WEEKS,
  rows: [
    {
      businessDate: '2026-12-15',
      weekday: 'terca',
      orders: 40,
      revenue: '1200.00',
    },
  ],
  total: { orders: 40, revenue: '1200.00' },
};

export const RANKING_CARD: CardOf<'product_ranking'> = {
  ...saved,
  kind: 'product_ranking',
  period: LAST_FOUR_WEEKS,
  rows: [
    {
      name: 'X Bacon',
      categoryName: 'Lanches',
      quantity: 120,
      revenue: '3600.00',
    },
  ],
};

export const CATEGORY_CARD: CardOf<'category_sales'> = {
  ...saved,
  kind: 'category_sales',
  period: LAST_FOUR_WEEKS,
  rows: [{ categoryName: 'Lanches', quantity: 300, revenue: '9000.00' }],
};

export const WEEKDAY_CARD: CardOf<'weekday_sales'> = {
  ...saved,
  kind: 'weekday_sales',
  period: LAST_FOUR_WEEKS,
  rows: [
    {
      weekday: 'sabado',
      nights: 4,
      orders: 201,
      revenue: '6000.00',
      averageOrders: '50.3',
      averageRevenue: '1500.00',
    },
  ],
};

const FIGURES = {
  orders: 100,
  revenue: '3000.00',
  averageTicket: '30.00',
  counter: 90,
  deliveries: 10,
  deliveryFees: '50.00',
};

export const SUMMARY_CARD: CardOf<'sales_summary'> = {
  ...saved,
  kind: 'sales_summary',
  period: LAST_FOUR_WEEKS,
  totals: FIGURES,
  previous: {
    from: '2026-10-22',
    to: '2026-11-18',
    totals: { ...FIGURES, orders: 125, revenue: '2500.00', deliveries: 0 },
  },
  changePercent: {
    revenue: '20.0',
    orders: '-20.0',
    averageTicket: '0.0',
    deliveries: null,
  },
  ifood: { orders: 12, gross: '480.00', commission: '96.00', net: '384.00' },
};

export const EXPENSES_CARD: CardOf<'expenses'> = {
  ...saved,
  kind: 'expenses',
  period: LAST_FOUR_WEEKS,
  rows: [
    { name: 'Assaí', count: 3, total: '1000.00' },
    { name: 'Gás', count: 2, total: '250.00' },
  ],
  total: { count: 5, total: '1250.00' },
  motoboy: {
    dailyRates: '300.00',
    deliveryFees: '200.00',
    totalCost: '500.00',
  },
};

const X_SALADA = {
  id: 2,
  name: 'X Salada',
  salePrice: '22.00',
  cmv: '11.00',
  cmvComplete: true,
  cmvPercent: '50.0',
  profit: '11.00',
  marginPercent: '50.0',
  profitTarget: '60.0',
  belowTarget: true,
};

export const COSTS_CARD: CardOf<'product_costs'> = {
  ...saved,
  options: [],
  kind: 'product_costs',
  query: null,
  onlyBelowTarget: false,
  rows: [
    X_SALADA,
    {
      ...X_SALADA,
      id: 3,
      name: 'X Novo',
      salePrice: null,
      cmvComplete: false,
      marginPercent: null,
      belowTarget: false,
    },
  ],
  similarCount: 2,
};

/** Duas compras de queijo; a primeira nota tem duas linhas. O menor preço é de uma compra mais antiga. */
export const PURCHASES_CARD: CardOf<'supply_purchases'> = {
  ...saved,
  kind: 'supply_purchases',
  period: LAST_FOUR_WEEKS,
  rows: [
    {
      supplyId: 12,
      supplyName: 'Muçarela',
      countUnit: 'kg',
      lowest: paidAt('29.9', '2026-12-01', 'Feira'),
      purchases: [
        { ...paidAt('34.64', '2026-12-10', 'Assaí'), quantity: '4.2' },
        { ...paidAt('39.9', '2026-12-10', 'Assaí'), quantity: '0.5' },
        { ...paidAt('31.7', '2026-12-05', 'Spani'), quantity: '5' },
      ],
    },
  ],
};

export const NOT_FOUND_CARD: CardOf<'supply_not_found'> = {
  ...saved,
  kind: 'supply_not_found',
  query: 'leite ninho',
  suggestions: [
    { id: 24, name: 'Leite em Pó', category: 'Doces', active: true },
  ],
  options: [
    {
      id: 'suggest-24',
      kind: 'include',
      label: 'Leite em Pó',
      productIds: [24],
      itemKind: 'SUPPLY',
    },
  ],
};

/** Os que têm período e tabela: sem linhas, cada um diz que não houve nada. */
export const PERIOD_REPORT_CARDS: Extract<AnswerCard, { rows: unknown[] }>[] = [
  NEIGHBORHOOD_CARD,
  DAILY_CARD,
  RANKING_CARD,
  CATEGORY_CARD,
  WEEKDAY_CARD,
  EXPENSES_CARD,
];
