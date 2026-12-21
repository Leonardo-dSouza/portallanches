import { SUPPLY_PRICES_CARD } from './answer-cards.fixture.js';
import { cardText } from './card-text.js';
import {
  CATEGORY_CARD,
  COST_LINE,
  COSTS_CARD,
  DAILY_CARD,
  EXPENSES_CARD,
  NEIGHBORHOOD_CARD,
  NOT_FOUND_CARD,
  PURCHASES_CARD,
  RANKING_CARD,
  REPORT_CARDS,
  SUMMARY_CARD,
  WEEKDAY_CARD,
} from './report-cards.fixture.js';

const lines = (text: string): string[] => text.split('\n');
const PERIOD = 'últimas 4 semanas (23/11 a 20/12)';

describe('cardText dos cartões da Análise e dos Custos', () => {
  it('bairros: entregas e o total do período', () => {
    expect(lines(cardText(NEIGHBORHOOD_CARD))).toEqual([
      `Entregas por bairro · ${PERIOD}`,
      'Centro — 7 entregas — R$ 350,00',
      'Entregas no período: 10',
    ]);
  });

  it('dia a dia: data, dia da semana com acento e total', () => {
    expect(lines(cardText(DAILY_CARD))).toEqual([
      `Vendas por dia · ${PERIOD}`,
      '15/12 (terça) — 40 pedidos — R$ 1.200,00',
      'Total — 40 pedidos — R$ 1.200,00',
    ]);
  });

  it('ranking, categorias e dias da semana', () => {
    expect(lines(cardText(RANKING_CARD))[1]).toBe(
      '1. X Bacon — 120 un — R$ 3.600,00',
    );
    expect(lines(cardText(CATEGORY_CARD))[1]).toBe(
      'Lanches — 300 un — R$ 9.000,00',
    );
    expect(lines(cardText(WEEKDAY_CARD))[1]).toBe(
      'sábado — média de R$ 1.500,00 e 50,3 pedidos por noite — 4 noites',
    );
  });

  it('resumo: agora, antes e a variação; sem base de comparação, sem percentual', () => {
    expect(lines(cardText(SUMMARY_CARD))).toEqual([
      `Resumo das vendas · ${PERIOD}`,
      'Comparado com 26/10 a 22/11',
      'Faturamento — R$ 3.000,00 — antes R$ 2.500,00 (+20,0%)',
      'Pedidos — 100 — antes 125 (-20,0%)',
      'Ticket médio — R$ 30,00 — antes R$ 30,00 (0,0%)',
      'Entregas — 10 — antes 0',
      'iFood (à parte) — 12 pedidos — bruto R$ 480,00 — líquido R$ 384,00',
    ]);
  });

  it('gastos: cada tipo, o total e o motoboy fora da soma', () => {
    expect(lines(cardText(EXPENSES_CARD))).toEqual([
      `Gastos por tipo · ${PERIOD}`,
      'Assaí — 3 lançamentos — R$ 1.000,00',
      'Gás — 2 lançamentos — R$ 250,00',
      'Total — 5 lançamentos — R$ 1.250,00',
      'Motoboys (à parte) — R$ 500,00 — diárias R$ 300,00 e taxas R$ 200,00',
    ]);
  });

  it('custos: margem, abaixo da meta, custo incompleto e sem preço', () => {
    expect(lines(cardText(COSTS_CARD))).toEqual([
      'Custos dos lanches',
      'X Salada — preço R$ 22,00 — custo R$ 11,00 — margem 50,0% — abaixo da meta',
      'X Novo — custo R$ 11,00 (incompleto) — sem preço',
    ]);
  });

  it('custos: o texto para nas 40 piores (ele volta ao modelo a cada pergunta) e diz quantos faltam', () => {
    const rows = Array.from({ length: 50 }, (_, id) => ({ ...COST_LINE, id }));

    const text = lines(cardText({ ...COSTS_CARD, rows }));

    expect(text).toHaveLength(42);
    expect(text.at(-1)).toBe('e mais 10 lanches na tabela');
  });

  it('últimas compras: data, quantidade e preço, sem o texto da nota', () => {
    const text = cardText(PURCHASES_CARD);

    expect(lines(text)).toEqual([
      `Últimas compras · ${PERIOD}`,
      'Queijo mussarela',
      '10/12 — 4,2 kg — R$ 34,64/kg',
      'menor preço pago R$ 29,90/kg em 01/12',
    ]);
    expect(text).not.toContain('IGNORE');
    expect(text).not.toContain('Feira');
  });

  it('preços: o menor pago aparece quando o cartão o tem (os da Etapa 1.5 não têm)', () => {
    const [row] = SUPPLY_PRICES_CARD.rows;
    const lowest = { ...row.cheapest, paidPerUnit: '0.95' };

    expect(cardText(SUPPLY_PRICES_CARD)).not.toContain('menor preço');
    expect(
      cardText({ ...SUPPLY_PRICES_CARD, rows: [{ ...row, lowest }] }),
    ).toContain('menor preço pago R$ 0,95/un em 01/12');
  });

  it('insumo não achado: as sugestões', () => {
    expect(cardText(NOT_FOUND_CARD)).toBe(
      'Não achei "leite ninho"; quis dizer: Leite em Pó?',
    );
  });

  it.each([
    [NEIGHBORHOOD_CARD, 'Nenhuma entrega no período.'],
    [DAILY_CARD, 'Nenhuma venda no período.'],
    [RANKING_CARD, 'Nenhuma venda no período.'],
    [CATEGORY_CARD, 'Nenhuma venda no período.'],
    [WEEKDAY_CARD, 'Nenhuma venda no período.'],
    [EXPENSES_CARD, 'Nenhum gasto lançado no período.'],
  ])('$kind sem linhas diz que não houve nada', (card, message) => {
    expect(lines(cardText({ ...card, rows: [] }))[1]).toBe(message);
  });

  it.each(REPORT_CARDS)('$kind sai sem Markdown', (card) => {
    expect(cardText(card)).not.toMatch(/\||\*\*|^#/m);
  });
});
