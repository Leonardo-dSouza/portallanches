// Fakes nomeados das portas das ferramentas. Os dados trazem de propósito campos com dados de clientes
// (nome, telefone, rua) além do que a porta pede: a spec de PII prova que nada disso sai.
import type { SessionUser } from '../../auth/session-user.js';
import type { AnswerEvidence } from '../contracts/answer-parts.js';
import type { ToolCall, ToolRunContext } from '../contracts/assistant-tool.js';
import type {
  ConsumptionHistory,
  ConsumptionSource,
} from '../contracts/consumption-source.js';
import type {
  AnalyticsReader,
  OpenFiadoReader,
  PeriodTotalsReader,
  PriceHistoryReader,
  PriceHistoryRow,
  ProductCostRow,
  ProductCostsReader,
  StockReader,
  StockRow,
} from './tool-reads.js';
import type { MenuRecipe } from '../domain/recipe-book.js';

export const OWNER: SessionUser = { id: 1, name: 'dono', role: 'ADMIN' };
/** Quarta 16/12/2026. */
export const TODAY = '2026-12-16';
export const PII = ['Maria da Silva', '11 98888-7777', 'Rua das Flores'];

export const NO_EVIDENCE: AnswerEvidence = {
  toolOutputs: [],
  cardTexts: [],
  questions: [],
};

/** Contexto de execução do dono sem evidência nenhuma (para `toolkit.run`). */
export const OWNER_CONTEXT: ToolRunContext = {
  user: OWNER,
  evidence: NO_EVIDENCE,
};

/**
 * Chamada de ferramenta com a entrada já validada, o dono da sessão e as evidências.
 *
 * @example await tool.handle(callWith({ periodo: { preset: 'hoje' } }))
 */
export function callWith<Input>(
  input: Input,
  evidence: AnswerEvidence = NO_EVIDENCE,
): ToolCall<Input> {
  return { input: () => input, user: () => OWNER, evidence: () => evidence };
}

const totals = (revenue: string, orders: number) => ({
  orders,
  revenue,
  averageTicket: '30.00',
  counter: orders - 10,
  deliveries: 10,
  deliveryFees: '50.00',
});

type AnalyticsFields =
  | 'from'
  | 'to'
  | 'elapsedTo'
  | 'totals'
  | 'previous'
  | 'changes'
  | 'byWeekday'
  | 'topProducts'
  | 'byCategory'
  | 'topNeighborhoods'
  | 'daily'
  | 'expenses';

/** Domingo 13 fechou sem pedido (noite sem expediente): fica fora do dia a dia. */
const NIGHTS = [
  { businessDate: '2026-12-11', orders: 60, revenue: '1800.00' },
  {
    businessDate: '2026-12-13',
    orders: 0,
    revenue: '0.00',
    noBusiness: true,
  },
  { businessDate: '2026-12-15', orders: 40, revenue: '1200.00' },
];

const ANALYTICS_BODY = {
  totals: totals('3000.00', 100),
  previous: {
    from: '2026-11-01',
    to: '2026-11-30',
    totals: totals('2500.00', 90),
  },
  changes: {
    revenue: '20.0',
    orders: '11.1',
    averageTicket: '0.0',
    deliveries: null,
  },
  byWeekday: [
    {
      weekday: 5,
      nights: 4,
      orders: 200,
      revenue: '6000.00',
      averageOrders: '50.0',
      averageRevenue: '1500.00',
    },
  ],
  topProducts: [
    {
      productId: 7,
      name: 'X Bacon',
      categoryName: 'Lanches',
      quantity: 120,
      revenue: '3600.00',
    },
  ],
  byCategory: [
    {
      categoryName: 'Lanches',
      quantity: 300,
      revenue: '9000.00',
      products: [],
    },
  ],
  topNeighborhoods: [
    { neighborhood: 'Centro', deliveries: 7, revenue: '350.00' },
    { neighborhood: 'Vila Nova', deliveries: 3, revenue: '120.00' },
  ],
  daily: NIGHTS,
  expenses: {
    total: '1250.00',
    count: 5,
    byType: [
      { name: 'Assaí', count: 3, total: '1000.00' },
      { name: 'Gás', count: 2, total: '250.00' },
    ],
  },
  topCustomers: [
    { name: PII[0], phone: PII[1], street: PII[2], total: '900.00' },
  ],
};

/** `AnalyticsService.forRange` com um relatório fixo e a lista de clientes (que não pode vazar). */
export class FakeAnalytics implements AnalyticsReader<AnalyticsFields> {
  readonly ranges: { from: string; to: string }[] = [];

  async forRange(from: string, to: string) {
    this.ranges.push({ from, to });
    return { from, to, elapsedTo: to, ...ANALYTICS_BODY };
  }
}

const PERIOD_TOTALS = {
  ifood: { count: 12, gross: '480.00', commission: '96.00', net: '384.00' },
  byPaymentMethod: [
    {
      paymentMethodId: 1,
      name: 'Dinheiro',
      ordersCount: 40,
      total: '1200.00',
      byMode: [],
    },
    {
      paymentMethodId: 2,
      name: 'Maquininha',
      ordersCount: 60,
      total: '1800.00',
      byMode: [
        { mode: 'CREDIT' as const, ordersCount: 20, total: '700.00' },
        { mode: 'PIX' as const, ordersCount: 40, total: '1100.00' },
      ],
    },
  ],
  withoutPaymentMethod: { count: 2, total: '50.00' },
  discounts: { count: 3, total: '61.06' },
  motoboy: {
    dailyRates: '300.00',
    deliveryFees: '200.00',
    totalCost: '500.00',
  },
};

/** `PeriodReportService.forRange`: iFood, formas de pagamento e motoboy do período. */
export class FakePeriodReports implements PeriodTotalsReader<
  'ifood' | 'byPaymentMethod' | 'withoutPaymentMethod' | 'motoboy' | 'discounts'
> {
  async forRange(from: string, to: string) {
    return { from, to, totals: PERIOD_TOTALS };
  }
}

export const PAO = 10;
const PRODUCTS: MenuRecipe[] = [
  {
    id: 1,
    components: [
      { supplyId: PAO, quantity: '1' },
      { supplyId: 12, quantity: '0.05' },
    ],
    bundleItems: [],
  },
  { id: 2, components: [], bundleItems: [{ productId: 1, quantity: 2 }] },
];
export const COST_ROWS: ProductCostRow[] = [
  {
    id: 1,
    name: 'X Bacon',
    salePrice: '30.00',
    cmv: '9.80',
    cmvComplete: true,
    cmvPercent: '32.7',
    profit: '20.20',
    marginPercent: '67.3',
    profitTarget: '60.0',
    belowTarget: false,
  },
  {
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
  },
];

/** `CostService.sheet`: CMV dos lanches (a planilha traz mais coisa, que a porta não pede). */
export class FakeCostSheet implements ProductCostsReader {
  constructor(private readonly rows: ProductCostRow[] = COST_ROWS) {}

  async sheet() {
    return { products: this.rows };
  }
}

/** Vendas por noite e as composições de todos os produtos (por padrão, o produto 1 e o combo 2). */
export class FakeConsumptionSource implements ConsumptionSource {
  readonly ranges: { from: string; to: string }[] = [];

  constructor(
    private readonly data: Omit<ConsumptionHistory, 'recipes'>,
    private readonly recipes: MenuRecipe[] = PRODUCTS,
  ) {}

  async history(from: string, to: string): Promise<ConsumptionHistory> {
    this.ranges.push({ from, to });
    return { ...this.data, recipes: this.recipes };
  }
}

const flags = {
  expired: false,
  expiringSoon: false,
  belowMin: false,
  outOfStock: false,
  oversold: false,
};
export const STOCK_ROWS: StockRow[] = [
  {
    supplyId: PAO,
    name: 'Pão de hambúrguer',
    countUnit: 'un',
    quantity: '20',
    minStock: '30',
    nextExpiry: null,
    flags: { ...flags, belowMin: true },
  },
  {
    supplyId: 30,
    name: 'Coca 2L',
    countUnit: 'un',
    quantity: '0',
    minStock: null,
    nextExpiry: null,
    flags: { ...flags, outOfStock: true },
  },
  {
    supplyId: 31,
    name: 'Maionese',
    countUnit: 'kg',
    quantity: '2',
    minStock: null,
    nextExpiry: '2026-12-18',
    flags: { ...flags, expiringSoon: true },
  },
];

/** `StockService.list` com o lote e o último movimento (quem lançou) que a porta não pede. */
export class FakeStock implements StockReader {
  constructor(private readonly rows: StockRow[] = STOCK_ROWS) {}

  async list() {
    return this.rows.map((row) => ({
      ...row,
      lastMovement: { userName: PII[0] },
    }));
  }
}

const paid = (
  paidPerUnit: string,
  vendorName: string,
  issuedAt = '2026-12-10T15:00:00.000Z',
) => ({
  productName: 'Queijo Mussarela peça',
  vendorName,
  paidPerUnit,
  issuedAt,
});

/** Três compras de queijo; a nota n9 tem duas linhas (peça e fatiado). O gasto g2 foi lançado às 22h de 01/12. */
const CHEESE_LINES = [
  { ...paid('34.64', 'Assaí'), purchaseKey: 'n9', quantity: '4.2' },
  { ...paid('39.9', 'Assaí'), purchaseKey: 'n9', quantity: '0.5' },
  {
    ...paid('31.7', 'Spani', '2026-12-05T15:00:00.000Z'),
    purchaseKey: 'n7',
    quantity: '5',
  },
  {
    ...paid('29.9', 'Feira', '2026-12-02T01:00:00.000Z'),
    purchaseKey: 'g2',
    quantity: '2',
  },
];
export const PRICE_ROWS: PriceHistoryRow[] = [
  {
    supplyId: 12,
    supplyName: 'Queijo mussarela',
    countUnit: 'kg',
    last: paid('34.64', 'Assaí'),
    cheapest: paid('31.70', 'Spani'),
    lowest: paid('29.9', 'Feira', '2026-12-02T01:00:00.000Z'),
    lines: CHEESE_LINES,
    spent: '2532.00',
    boughtQuantity: '73.1',
    averagePerUnit: '34.6375',
    purchaseCount: 23,
  },
  {
    supplyId: 30,
    supplyName: 'Coca 2L',
    countUnit: 'un',
    last: paid('9.99', 'Assaí'),
    cheapest: paid('9.49', 'Assaí'),
    lowest: paid('9.49', 'Assaí'),
    lines: [{ ...paid('9.99', 'Assaí'), purchaseKey: 'n3', quantity: '6' }],
    spent: '400.00',
    boughtQuantity: '41',
    averagePerUnit: '9.7561',
    purchaseCount: 4,
  },
];

/** `PurchaseService.priceHistory` com as ofertas por mercado (que a ferramenta não repassa). */
export class FakePriceHistory implements PriceHistoryReader {
  readonly ranges: { from: string; to: string }[] = [];

  constructor(private readonly rows: PriceHistoryRow[] = PRICE_ROWS) {}

  async priceHistory(from: string, to: string) {
    this.ranges.push({ from, to });
    return this.rows.map((row) => ({ ...row, offers: [] }));
  }
}

/** `FiadoQueryService.listOpen` com nome, telefone e pedidos de cada cliente. */
export class FakeOpenFiado implements OpenFiadoReader {
  async listOpen() {
    return [
      {
        customerId: 1,
        name: PII[0],
        phone: PII[1],
        openTotal: '120.50',
        orders: [{ street: PII[2] }],
      },
      {
        customerId: 2,
        name: 'João',
        phone: null,
        openTotal: '79.50',
        orders: [],
      },
    ];
  }
}
