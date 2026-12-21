// Texto de cada cartão (Etapa 1.5, seção 4): tabela em linhas simples, sem Markdown. Vai junto do conteúdo da
// mensagem na janela do modelo ("e a 2L?" entende o que foi mostrado), é o `content` da mensagem nascida de um
// clique (risco 12) e será a saída do WhatsApp. Texto que veio da nota (SEFAZ) fica fora (risco 6).
import type {
  CardBody,
  ItemRef,
  MonthRow,
  MonthTotal,
  PaidLine,
  ProductSalesRow,
  StockCardRow,
  StockFlags,
  SupplyForecastRow,
  SupplyPriceRow,
  SupplyPurchasesRow,
} from '../contracts/answer-parts.js';
import {
  CARD_SEPARATOR,
  brl,
  dayMonth,
  formatQuantity,
  periodHeader,
} from './card-format.js';
import { formatCalcValue } from './calculation.js';
import { monthLabel } from './periods.js';
import {
  categoryText,
  costsText,
  dailyText,
  expensesText,
  neighborhoodText,
  rankingText,
  summaryText,
  weekdayText,
} from './report-card-text.js';

type Body<K extends CardBody['kind']> = Extract<CardBody, { kind: K }>;

const SEP = CARD_SEPARATOR;

const FLAG_TEXTS: [keyof StockFlags, string][] = [
  ['expired', 'vencido'],
  ['expiringSoon', 'vence logo'],
  ['belowMin', 'abaixo do mínimo'],
  ['outOfStock', 'sem estoque'],
  ['oversold', 'vendeu mais que o estoque'],
];

const names = (items: ItemRef[]): string =>
  items.map((item) => item.name).join(', ');

function salesRow(row: ProductSalesRow): string {
  const name = row.active ? row.name : `${row.name} (fora do cardápio)`;
  return [name, `${row.quantity} un`, brl(row.revenue)].join(SEP);
}

function comboText(card: Body<'product_sales'>): string | null {
  if (card.inCombos.length === 0) return null;
  const parts = card.inCombos.map((line) => {
    const row = card.rows.find((entry) => entry.id === line.productId);
    return `${row?.name ?? `Produto ${line.productId}`}: ${line.quantity} un`;
  });
  return `Dentro de combos${SEP}${parts.join('; ')}`;
}

function salesNotes(card: Body<'product_sales'>): (string | null)[] {
  const { ifood, leftOut, similarCount } = card;
  return [
    ifood &&
      `iFood (à parte)${SEP}${ifood.quantity} un${SEP}bruto ${brl(ifood.revenue)}`,
    comboText(card),
    similarCount > 0 ? `+${similarCount} parecidos fora da tabela` : null,
    leftOut.length > 0 ? `Deixei de fora: ${names(leftOut)}` : null,
  ];
}

function productSalesText(card: Body<'product_sales'>): (string | null)[] {
  const title = card.query ? `Vendas de ${card.query}` : 'Vendas por produto';
  const header = `${title} · ${periodHeader(card.period)}`;
  if (card.rows.length === 0) {
    return [header, `Não achei; quis dizer: ${names(card.suggestions)}?`];
  }
  const { quantity, revenue } = card.total;
  const total = ['Total', `${quantity} un`, brl(revenue)].join(SEP);
  return [header, ...card.rows.map(salesRow), total, ...salesNotes(card)];
}

const monthTotal = (total: MonthTotal): string =>
  `${brl(total.revenue)}${SEP}${total.orders} pedidos`;

function monthRow(row: MonthRow): string {
  const payments = row.byPayment
    .map((payment) => `${payment.method} ${brl(payment.total)}`)
    .join(', ');
  const ifood =
    Number(row.ifoodGross) > 0 ? `iFood bruto ${brl(row.ifoodGross)}` : null;
  const parts = [
    monthLabel(row.month),
    monthTotal(row),
    payments || null,
    ifood,
  ];
  return parts.filter((part) => part !== null).join(SEP);
}

function monthlyText(card: Body<'monthly_sales'>): (string | null)[] {
  const header = card.clamped
    ? 'Vendas por mês (só os últimos 13 meses)'
    : 'Vendas por mês';
  const months = card.averagedMonths.map(monthLabel).join(', ');
  const average =
    card.closedMonthsAverage &&
    `Média dos meses fechados (${months})${SEP}${monthTotal(card.closedMonthsAverage)}`;
  const total = `Total${SEP}${monthTotal(card.total)}`;
  return [header, ...card.rows.map(monthRow), total, average];
}

function stockRow(row: StockCardRow): string {
  if (!row.tracked) return `${row.name}${SEP}sem controle de estoque`;
  const minimum = row.minStock
    ? ` (mínimo ${formatQuantity(row.minStock)})`
    : '';
  const amount = `${formatQuantity(row.quantity ?? 0)} ${row.countUnit}${minimum}`;
  const expiry = row.nextExpiry && `validade ${dayMonth(row.nextExpiry)}`;
  const flags = FLAG_TEXTS.filter(([flag]) => row.flags[flag]).map(
    ([, text]) => text,
  );
  return [row.name, amount, expiry, ...flags].filter(Boolean).join(SEP);
}

function stockText(card: Body<'stock'>): (string | null)[] {
  const leftOut =
    card.leftOut.length > 0 ? `Deixei de fora: ${names(card.leftOut)}` : null;
  return ['Estoque', ...card.rows.map(stockRow), leftOut];
}

function forecastRow(row: SupplyForecastRow): string {
  const unit = row.countUnit;
  const balance = row.balanceKnown
    ? `saldo ${formatQuantity(row.balance)}`
    : 'saldo desconhecido';
  const account = `espera ${formatQuantity(row.expected)} + ${row.marginPercent}% = ${formatQuantity(row.withMargin)}; ${balance}`;
  return `${row.supplyName}${SEP}pedir ${row.toOrder} ${unit} (${account})`;
}

const lowestText = (lowest: PaidLine, unit: string): string =>
  `menor preço pago ${brl(lowest.paidPerUnit)}${unit} em ${dayMonth(lowest.issuedAt)}`;

function priceRow(row: SupplyPriceRow): string {
  const unit = `/${row.countUnit}`;
  const average =
    row.averagePerUnit && `média ${brl(row.averagePerUnit)}${unit}`;
  return [
    row.supplyName,
    `último ${brl(row.last.paidPerUnit)}${unit} em ${dayMonth(row.last.issuedAt)}`,
    `mais barato ${brl(row.cheapest.paidPerUnit)}${unit} em ${dayMonth(row.cheapest.issuedAt)}`,
    row.lowest && lowestText(row.lowest, unit),
    average,
    `${row.purchaseCount} compras, ${brl(row.spent)}`,
  ]
    .filter(Boolean)
    .join(SEP);
}

/** Mercado e marca vêm da nota: ficam na tabela da tela, fora do texto (risco 6). */
function purchasesOf(row: SupplyPurchasesRow): string[] {
  const unit = `/${row.countUnit}`;
  const entries = row.purchases.map((entry) =>
    [
      dayMonth(entry.issuedAt),
      `${formatQuantity(entry.quantity)} ${row.countUnit}`,
      `${brl(entry.paidPerUnit)}${unit}`,
    ].join(SEP),
  );
  return [row.supplyName, ...entries, lowestText(row.lowest, unit)];
}

function purchasesText(card: Body<'supply_purchases'>): string[] {
  const header = `Últimas compras · ${periodHeader(card.period)}`;
  return [header, ...card.rows.flatMap(purchasesOf)];
}

function pricesText(card: Body<'supply_prices'>): string[] {
  const header = `Preços pagos · ${periodHeader(card.period)}`;
  return [header, ...card.rows.map(priceRow)];
}

const notFoundText = (card: Body<'supply_not_found'>): string[] => [
  `Não achei "${card.query}"; quis dizer: ${names(card.suggestions)}?`,
];

function consumptionText(card: Body<'supply_consumption'>): string[] {
  const rows = card.rows.map(
    (row) =>
      `${row.supplyName}${SEP}${formatQuantity(row.total)} ${row.countUnit} em ${row.openNights} noites abertas`,
  );
  return [`Consumo · ${periodHeader(card.period)}`, ...rows];
}

function calculationText(card: Body<'calculation'>): string[] {
  const terms = card.terms.map(
    (term) => `${term.rotulo} (${formatCalcValue(term.valor, card.unit)})`,
  );
  return [`Conta: ${card.expression}`, `Parcelas: ${terms.join(', ')}`];
}

type CardTexts = {
  [K in CardBody['kind']]: (card: Body<K>) => (string | null)[];
};

const CARD_TEXTS: CardTexts = {
  product_sales: productSalesText,
  monthly_sales: monthlyText,
  stock: stockText,
  forecast: (card) => ['Quanto pedir', ...card.rows.map(forecastRow)],
  supply_prices: pricesText,
  supply_purchases: purchasesText,
  supply_not_found: notFoundText,
  supply_consumption: consumptionText,
  calculation: calculationText,
  neighborhood_sales: neighborhoodText,
  daily_sales: dailyText,
  product_ranking: rankingText,
  category_sales: categoryText,
  weekday_sales: weekdayText,
  sales_summary: summaryText,
  expenses: expensesText,
  product_costs: costsText,
};

/** O mapa casa cada `kind` com o seu texto; o TypeScript não liga os dois sozinho, daí o cast. */
const cardLines = (card: CardBody): (string | null)[] =>
  (CARD_TEXTS[card.kind] as (body: CardBody) => (string | null)[])(card);

/**
 * Texto puro do cartão, uma linha por item.
 *
 * @example cardText(cartaoDeVendas) // 'Vendas de cocas · últimas 4 semanas (23/11 a 20/12)\nCoca-Cola 2L — 18 un — R$ 270,00\n…'
 */
export function cardText(card: CardBody): string {
  return cardLines(card)
    .filter((line): line is string => Boolean(line))
    .join('\n');
}
