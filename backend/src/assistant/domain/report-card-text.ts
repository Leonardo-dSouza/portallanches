// Texto dos cartões que cobrem a Análise e os Custos (Etapa 1.6), no mesmo formato de `card-text.ts`.
import type { CardBody } from '../contracts/answer-parts.js';
import type {
  MotoboyFigures,
  ProductCostLine,
  SalesFigures,
  WeekdayRow,
} from '../contracts/report-rows.js';
import {
  brl,
  CARD_SEPARATOR,
  dayMonth,
  formatPercent,
  periodHeader,
} from './card-format.js';
import { weekdayLabel } from './weekdays.js';

type Body<K extends CardBody['kind']> = Extract<CardBody, { kind: K }>;
type CardLines = (string | null)[];

const line = (...parts: (string | null)[]): string =>
  parts.filter(Boolean).join(CARD_SEPARATOR);

/** Cabeçalho e linhas; período sem movimento diz isso em vez de acabar no cabeçalho. */
function tableLines(header: string, rows: string[], empty: string): string[] {
  return [header, ...(rows.length > 0 ? rows : [empty])];
}

const NO_SALES = 'Nenhuma venda no período.';

export function neighborhoodText(card: Body<'neighborhood_sales'>): CardLines {
  const rows = card.rows.map((row) =>
    line(row.neighborhood, `${row.deliveries} entregas`, brl(row.revenue)),
  );
  const header = `Entregas por bairro · ${periodHeader(card.period)}`;
  const total = `Entregas no período: ${card.deliveries}`;
  return [...tableLines(header, rows, 'Nenhuma entrega no período.'), total];
}

export function dailyText(card: Body<'daily_sales'>): CardLines {
  const rows = card.rows.map((row) =>
    line(
      `${dayMonth(row.businessDate)} (${weekdayLabel(row.weekday)})`,
      `${row.orders} pedidos`,
      brl(row.revenue),
    ),
  );
  const { orders, revenue } = card.total;
  return [
    ...tableLines(
      `Vendas por dia · ${periodHeader(card.period)}`,
      rows,
      NO_SALES,
    ),
    line('Total', `${orders} pedidos`, brl(revenue)),
  ];
}

export function rankingText(card: Body<'product_ranking'>): CardLines {
  const rows = card.rows.map((row, index) =>
    line(`${index + 1}. ${row.name}`, `${row.quantity} un`, brl(row.revenue)),
  );
  const header = `Mais vendidos · ${periodHeader(card.period)}`;
  return tableLines(header, rows, NO_SALES);
}

export function categoryText(card: Body<'category_sales'>): CardLines {
  const rows = card.rows.map((row) =>
    line(row.categoryName, `${row.quantity} un`, brl(row.revenue)),
  );
  const header = `Vendas por categoria · ${periodHeader(card.period)}`;
  return tableLines(header, rows, NO_SALES);
}

const weekdayRow = (row: WeekdayRow): string =>
  line(
    weekdayLabel(row.weekday),
    `média de ${brl(row.averageRevenue)} e ${row.averageOrders.replace('.', ',')} pedidos por noite`,
    `${row.nights} noites`,
  );

export function weekdayText(card: Body<'weekday_sales'>): CardLines {
  const header = `Vendas por dia da semana · ${periodHeader(card.period)}`;
  return tableLines(header, card.rows.map(weekdayRow), NO_SALES);
}

const FIGURES: [
  keyof Body<'sales_summary'>['changePercent'],
  string,
  (totals: SalesFigures) => string,
][] = [
  ['revenue', 'Faturamento', (totals) => brl(totals.revenue)],
  ['orders', 'Pedidos', (totals) => String(totals.orders)],
  ['averageTicket', 'Ticket médio', (totals) => brl(totals.averageTicket)],
  ['deliveries', 'Entregas', (totals) => String(totals.deliveries)],
];

export function summaryText(card: Body<'sales_summary'>): CardLines {
  const { totals, previous, changePercent, ifood } = card;
  const rows = FIGURES.map(([key, label, show]) => {
    const change = changePercent[key];
    const variation = change === null ? '' : ` (${formatPercent(change)})`;
    return line(
      label,
      show(totals),
      `antes ${show(previous.totals)}${variation}`,
    );
  });
  return [
    `Resumo das vendas · ${periodHeader(card.period)}`,
    `Comparado com ${dayMonth(previous.from)} a ${dayMonth(previous.to)}`,
    ...rows,
    ifood.orders > 0
      ? line(
          'iFood (à parte)',
          `${ifood.orders} pedidos`,
          `bruto ${brl(ifood.gross)}`,
          `líquido ${brl(ifood.net)}`,
        )
      : null,
  ];
}

const motoboyLine = (motoboy: MotoboyFigures): string | null =>
  Number(motoboy.totalCost) > 0
    ? line(
        'Motoboys (à parte)',
        brl(motoboy.totalCost),
        `diárias ${brl(motoboy.dailyRates)} e taxas ${brl(motoboy.deliveryFees)}`,
      )
    : null;

export function expensesText(card: Body<'expenses'>): CardLines {
  const rows = card.rows.map((row) =>
    line(row.name, `${row.count} lançamentos`, brl(row.total)),
  );
  const { count, total } = card.total;
  return [
    ...tableLines(
      `Gastos por tipo · ${periodHeader(card.period)}`,
      rows,
      'Nenhum gasto lançado no período.',
    ),
    line('Total', `${count} lançamentos`, brl(total)),
    motoboyLine(card.motoboy),
  ];
}

/** Este texto volta ao modelo em cada pergunta seguinte: as piores margens bastam. */
const COST_LINES = 40;

function costRow(row: ProductCostLine): string {
  const cost = `custo ${brl(row.cmv)}${row.cmvComplete ? '' : ' (incompleto)'}`;
  const margin =
    row.marginPercent === null
      ? 'sem preço'
      : `margem ${row.marginPercent.replace('.', ',')}%`;
  const price = row.salePrice && `preço ${brl(row.salePrice)}`;
  return line(
    row.name,
    price,
    cost,
    margin,
    row.belowTarget ? 'abaixo da meta' : null,
  );
}

export function costsText(card: Body<'product_costs'>): CardLines {
  const title = card.onlyBelowTarget
    ? 'Lanches abaixo da meta'
    : 'Custos dos lanches';
  const similar =
    card.similarCount > 0
      ? `+${card.similarCount} parecidos fora da tabela`
      : null;
  const header = card.query ? `${title}: ${card.query}` : title;
  const hidden = card.rows.length - COST_LINES;
  const rows = card.rows.slice(0, COST_LINES).map(costRow);
  const more = hidden > 0 ? `e mais ${hidden} lanches na tabela` : null;
  return [header, ...rows, more, similar];
}
