import type { AnswerCard, CardBody } from '../contracts/answer-parts.js';
import {
  MONTHLY_SALES_CARD,
  PRODUCT_SALES_CARD,
  STOCK_CARD,
} from './answer-cards.fixture.js';
import {
  defaultShortcutLabel,
  relativeShortcutInput,
  runnableShortcutInput,
} from './pinned-query.js';
import { monthlyOptions, periodOptions } from './refine-options.js';

// Quarta 16/12/2026: esta semana = 14 a 16/12; mês passado = novembro.
const MADE_ON = '2026-12-16';

const asCard = (
  body: CardBody,
  options = periodOptions(MADE_ON),
): AnswerCard => ({
  ...body,
  v: 1,
  options,
  source: null,
});

const salesFor = (from: string, to: string): AnswerCard =>
  asCard({
    ...PRODUCT_SALES_CARD,
    period: { from, to, label: '', clamped: false },
  });

const monthlyFor = (months: string[]): AnswerCard => {
  const rows = months.map((month) => ({
    ...MONTHLY_SALES_CARD.rows[0],
    month,
  }));
  return asCard(
    { ...MONTHLY_SALES_CARD, rows },
    monthlyOptions(MADE_ON, '2026-09-12'),
  );
};

describe('relativeShortcutInput', () => {
  it.each([
    [
      'esta semana (botão)',
      { de: '2026-12-14', ate: '2026-12-16' },
      salesFor('2026-12-14', '2026-12-16'),
      'esta_semana',
    ],
    [
      'novembro pedido em dezembro',
      { mes: 11 },
      salesFor('2026-11-01', '2026-11-30'),
      'mes_passado',
    ],
    [
      'dezembro até hoje',
      { de: '2026-12-01', ate: '2026-12-16' },
      salesFor('2026-12-01', '2026-12-16'),
      'este_mes',
    ],
    [
      'intervalo qualquer',
      { de: '2026-12-02', ate: '2026-12-09' },
      salesFor('2026-12-02', '2026-12-09'),
      'ultimas_4_semanas',
    ],
  ])('%s → preset relativo', (_case, periodo, card, preset) => {
    expect(
      relativeShortcutInput(
        'get_product_sales',
        { busca: 'coca', periodo },
        card,
      ),
    ).toEqual({ busca: 'coca', periodo: { preset } });
  });

  it('preset e entrada sem período ficam como estão; estoque não tem período', () => {
    const card = salesFor('2026-12-15', '2026-12-15');
    const yesterday = { busca: 'coca', periodo: { preset: 'ontem' } };

    expect(relativeShortcutInput('get_product_sales', yesterday, card)).toEqual(
      yesterday,
    );
    expect(
      relativeShortcutInput('get_product_sales', { busca: 'coca' }, card),
    ).toEqual({ busca: 'coca' });
    expect(
      relativeShortcutInput(
        'get_stock_status',
        { filtro: 'todos', busca: 'pão' },
        asCard(STOCK_CARD, []),
      ),
    ).toEqual({ filtro: 'todos', busca: 'pão' });
  });

  it('série por mês: últimos 3 meses, desde o início, ou os 6 meses padrão', () => {
    const lastThree = monthlyFor(['2026-10', '2026-11', '2026-12']);
    const sinceStart = monthlyFor(['2026-09', '2026-10', '2026-11', '2026-12']);
    const oldRange = monthlyFor(['2026-09', '2026-10']);

    expect(
      relativeShortcutInput(
        'get_sales_by_month',
        { deMes: '2026-10', ateMes: '2026-12' },
        lastThree,
      ),
    ).toEqual({ ultimosMeses: 3 });
    expect(
      relativeShortcutInput(
        'get_sales_by_month',
        { deMes: '2026-09', ateMes: '2026-12' },
        sinceStart,
      ),
    ).toEqual({ desdeOInicio: true });
    expect(
      relativeShortcutInput(
        'get_sales_by_month',
        { desdeOInicio: true, ateMes: '2026-11' },
        oldRange,
      ),
    ).toEqual({ desdeOInicio: true });
    expect(
      relativeShortcutInput(
        'get_sales_by_month',
        { deMes: '2026-09', ateMes: '2026-10' },
        oldRange,
      ),
    ).toEqual({});
  });
});

describe('runnableShortcutInput', () => {
  it('"últimos 3 meses" vira deMes contado do mês de hoje; o resto passa igual', () => {
    expect(
      runnableShortcutInput(
        'get_sales_by_month',
        { ultimosMeses: 3 },
        '2027-02-10',
      ),
    ).toEqual({
      deMes: '2026-12',
    });
    const sales = { busca: 'coca', periodo: { preset: 'esta_semana' } };
    expect(
      runnableShortcutInput('get_product_sales', sales, '2027-02-10'),
    ).toEqual(sales);
  });
});

describe('defaultShortcutLabel', () => {
  it.each([
    [
      'get_product_sales',
      { busca: 'coca', periodo: { preset: 'esta_semana' } },
      'Vendas de coca · esta semana',
    ],
    [
      'get_product_sales',
      { produtoIds: [1] },
      'Vendas por produto · últimas 4 semanas',
    ],
    ['get_stock_status', { filtro: 'todos', busca: 'pão' }, 'Estoque de pão'],
    [
      'forecast_supply_order',
      { insumoId: 10, dias: ['sexta'] },
      'Quanto pedir',
    ],
    [
      'get_sales_by_month',
      { ultimosMeses: 3 },
      'Vendas por mês · últimos 3 meses',
    ],
    [
      'get_sales_by_month',
      { desdeOInicio: true },
      'Vendas por mês · desde o início',
    ],
    ['get_sales_summary', {}, 'Resumo das vendas · últimas 4 semanas'],
    [
      'get_sales_breakdown',
      { por: 'bairro', periodo: { preset: 'este_mes' } },
      'Entregas por bairro · este mês',
    ],
    [
      'get_sales_breakdown',
      { por: 'dia', periodo: { preset: 'semana_passada' } },
      'Vendas por dia · semana passada',
    ],
    ['get_top_products', {}, 'Mais vendidos · últimas 4 semanas'],
    [
      'get_top_products',
      { por: 'categoria', periodo: { preset: 'hoje' } },
      'Vendas por categoria · hoje',
    ],
    [
      'get_sales_by_weekday',
      { periodo: { preset: 'este_mes' } },
      'Vendas por dia da semana · este mês',
    ],
    [
      'get_expenses_summary',
      { periodo: { preset: 'mes_passado' } },
      'Gastos por tipo · mês passado',
    ],
    [
      'get_product_costs',
      { filtro: 'todos', busca: null },
      'Custos dos lanches',
    ],
    [
      'get_product_costs',
      { filtro: 'abaixo_da_meta', busca: null },
      'Lanches abaixo da meta',
    ],
    [
      'get_supply_prices',
      { busca: 'queijo', periodo: { preset: 'este_mes' } },
      'Preços de queijo · este mês',
    ],
    [
      'get_supply_prices',
      { busca: 'queijo', ultimasCompras: 2 },
      'Últimas 2 compras de queijo',
    ],
    ['get_supply_prices', { insumoId: 12, ultimasCompras: 1 }, 'Última compra'],
    [
      'get_supply_consumption',
      { busca: 'pão', periodo: { preset: 'esta_semana' } },
      'Consumo de pão · esta semana',
    ],
    [
      'get_product_sales',
      { busca: 'refrigerante de dois litros gelado' },
      'Vendas de refrigerante de dois litros g…',
    ],
  ])('%s %j → "%s"', (tool, input, label) => {
    expect(defaultShortcutLabel(tool, input)).toBe(label);
    expect(label.length).toBeLessThanOrEqual(40);
  });
});
