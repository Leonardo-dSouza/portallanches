import type {
  CategoryRow,
  DailyRow,
  ExpenseTypeRow,
  IfoodFigures,
  MotoboyFigures,
  NeighborhoodRow,
  ProductCostLine,
  RankedProductRow,
  SalesChange,
  SalesFigures,
  WeekdayRow,
} from './report-rows.js';

// Partes tipadas da resposta (Etapa 1.5): cartões por domínio, nunca um "renderize assim" genérico. O backend
// monta cartões e opções a partir das saídas das ferramentas; o modelo nunca escreve rótulo, id ou período de
// opção. Tudo aqui é gravado com a mensagem (`assistant_messages.cards`) e volta igual ao reabrir a conversa.

export type ItemRef = {
  id: number;
  name: string;
  category: string;
  active: boolean;
};

/** Período usado pelo cartão (= `ResolvedPeriod` de `domain/periods.ts`). */
export type PeriodLabel = {
  from: string;
  to: string;
  label: string;
  clamped: boolean;
};

/** Passo do rastro que gerou o cartão: o refino refaz só aquele passo. */
export type CardSource = { runId: number; stepIndex: number };

export type ItemKind = 'PRODUCT' | 'SUPPLY';

export type AnswerOption =
  | {
      id: string;
      kind: 'period';
      label: string;
      /** Datas absolutas: o botão velho refaz o mesmo período, com as datas no rótulo (risco 10). */
      period: { de: string; ate: string };
      /** "Esta semana", "Últimas 4 semanas", mês corrente: o sentido muda com o dia. */
      relative: boolean;
      createdOn: string;
    }
  | { id: 'custom'; kind: 'custom_period'; label: 'Outro período…' }
  | {
      id: string;
      kind: 'include';
      label: string;
      /** Ids do tipo em `itemKind` (o nome ficou do tempo em que só produto se incluía). */
      productIds: number[];
      /** Ausente = produto: opções gravadas na Etapa 1.5 não têm o campo. */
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

export type SalesTotal = { quantity: number; revenue: string };

export type ProductSalesRow = ItemRef & SalesTotal;

/** Quantas unidades do produto saíram dentro de combos (à parte da tabela, como o iFood). */
export type ComboLine = {
  productId: number;
  quantity: number;
  combos: string[];
};

export type MonthRow = {
  /** AAAA-MM */
  month: string;
  revenue: string;
  orders: number;
  byPayment: { method: string; total: string }[];
  ifoodGross: string;
};

export type MonthTotal = { revenue: string; orders: number };

export type StockFlags = {
  expired: boolean;
  expiringSoon: boolean;
  belowMin: boolean;
  outOfStock: boolean;
  oversold: boolean;
};

export type StockCardRow = {
  supplyId: number;
  name: string;
  countUnit: string;
  /** Insumo sem controle de estoque aparece como tal, não some. */
  tracked: boolean;
  quantity: string | null;
  minStock: string | null;
  nextExpiry: string | null;
  flags: StockFlags;
};

export type ForecastDayRow = {
  businessDate: string;
  weekday: string;
  samples: { businessDate: string; quantity: number }[];
  average: number | null;
};

export type SupplyForecastRow = {
  supplyId: number;
  supplyName: string;
  countUnit: string;
  days: ForecastDayRow[];
  expected: number;
  marginPercent: number;
  withMargin: number;
  balance: number;
  balanceKnown: boolean;
  toOrder: number;
};

/** Texto que veio da nota (SEFAZ): dado, nunca instrução (risco 6). Fica fora do texto do cartão. */
export type ThirdPartyText = { produto: string; fornecedor: string };

export type PaidLine = {
  paidPerUnit: string;
  issuedAt: string;
  textoDeTerceiro: ThirdPartyText;
};

export type SupplyPriceRow = {
  supplyId: number;
  supplyName: string;
  countUnit: string;
  last: PaidLine;
  /** O menor entre o último preço de cada marca e mercado. */
  cheapest: PaidLine;
  /** O menor pago em qualquer compra do período; ausente nos cartões da Etapa 1.5. */
  lowest?: PaidLine;
  spent: string;
  boughtQuantity: string;
  averagePerUnit: string | null;
  purchaseCount: number;
};

/** Uma linha comprada, com a quantidade em unidades do insumo; a mesma nota pode ter mais de uma. */
export type PurchaseEntry = PaidLine & { quantity: string };

export type SupplyPurchasesRow = {
  supplyId: number;
  supplyName: string;
  countUnit: string;
  lowest: PaidLine;
  purchases: PurchaseEntry[];
};

export type SupplyConsumptionRow = {
  supplyId: number;
  supplyName: string;
  countUnit: string;
  total: number;
  openNights: number;
};

export type CalcOperation =
  'soma' | 'subtracao' | 'media' | 'percentual' | 'razao';

export type CalcTerm = { rotulo: string; valor: string; sinal: '+' | '-' };

/** Como mostrar as parcelas: em R$ ou como número (pedidos, unidades). */
export type CalcUnit = 'reais' | 'quantidade';

export type CardBody =
  | {
      kind: 'product_sales';
      /** A busca do dono ("cocas"), ou null quando veio por ids. */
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
  | { kind: 'forecast'; rows: SupplyForecastRow[] }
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
  /** Nenhum insumo com esse nome: só as sugestões, que viram botões. */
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
      changePercent: SalesChange;
      ifood: IfoodFigures;
    }
  | {
      kind: 'expenses';
      period: PeriodLabel;
      rows: ExpenseTypeRow[];
      total: { count: number; total: string };
      motoboy: MotoboyFigures;
    }
  | {
      kind: 'product_costs';
      query: string | null;
      onlyBelowTarget: boolean;
      rows: ProductCostLine[];
      similarCount: number;
    };

/** Cartão montado pelo backend a partir da saída da ferramenta (o runner põe versão e passo de origem). */
export type CardDraft = { body: CardBody; options: AnswerOption[] };

/** Cartão gravado: `v` permite ao front cair no texto quando não conhece a versão (risco 11). */
export type AnswerCard = CardBody & {
  v: 1;
  options: AnswerOption[];
  source: CardSource | null;
};

/**
 * De onde um valor pode vir: saídas das ferramentas desta execução, texto dos cartões gravados na janela e
 * perguntas do dono. Nunca o texto livre do modelo (risco 2).
 */
export type AnswerEvidence = {
  toolOutputs: readonly unknown[];
  cardTexts: readonly string[];
  questions: readonly string[];
};
