// Texto de cada cartão (Etapa 1.5, seção 4): tabela em linhas simples, sem Markdown. Vai junto do conteúdo da
// mensagem na janela do modelo ("e a 2L?" entende o que foi mostrado), é o `content` da mensagem nascida de um
// clique (risco 12) e será a saída do WhatsApp. Texto que veio da nota (SEFAZ) fica fora (risco 6).
import type {
  CardBody,
  ItemRef,
  MonthRow,
  MonthTotal,
  ProductSalesRow,
  StockCardRow,
  StockFlags,
  SupplyForecastRow,
  SupplyPriceRow,
} from '../contracts/answer-parts.js';
import { brl, dayMonth, formatQuantity, periodHeader } from './card-format.js';
import { formatCalcValue } from './calculation.js';
import { monthLabel } from './periods.js';

type Body<K extends CardBody['kind']> = Extract<CardBody, { kind: K }>;

const SEP = ' — ';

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

function priceRow(row: SupplyPriceRow): string {
  const unit = `/${row.countUnit}`;
  const average =
    row.averagePerUnit && `média ${brl(row.averagePerUnit)}${unit}`;
  return [
    row.supplyName,
    `último ${brl(row.last.paidPerUnit)}${unit} em ${dayMonth(row.last.issuedAt)}`,
    `mais barato ${brl(row.cheapest.paidPerUnit)}${unit} em ${dayMonth(row.cheapest.issuedAt)}`,
    average,
    `${row.purchaseCount} compras, ${brl(row.spent)}`,
  ]
    .filter(Boolean)
    .join(SEP);
}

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

function cardLines(card: CardBody): (string | null)[] {
  switch (card.kind) {
    case 'product_sales':
      return productSalesText(card);
    case 'monthly_sales':
      return monthlyText(card);
    case 'stock':
      return stockText(card);
    case 'forecast':
      return ['Quanto pedir', ...card.rows.map(forecastRow)];
    case 'supply_prices':
      return [
        `Preços pagos · ${periodHeader(card.period)}`,
        ...card.rows.map(priceRow),
      ];
    case 'supply_consumption':
      return consumptionText(card);
    case 'calculation':
      return calculationText(card);
  }
}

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
