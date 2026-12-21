import {
  ALL_CARDS,
  CALCULATION_CARD,
  COCA_LATA,
  FORECAST_CARD,
  FOUR_WEEKS,
  MONTHLY_SALES_CARD,
  PRODUCT_SALES_CARD,
  STOCK_CARD,
  SUPPLY_CONSUMPTION_CARD,
  SUPPLY_PRICES_CARD,
} from './answer-cards.fixture.js';
import { cardText } from './card-text.js';

const lines = (text: string): string[] => text.split('\n');

describe('cardText', () => {
  it('vendas por produto: tabela, total, iFood e combos à parte, deixados de fora', () => {
    expect(lines(cardText(PRODUCT_SALES_CARD))).toEqual([
      'Vendas de cocas · últimas 4 semanas (23/11 a 20/12)',
      'Coca-Cola 2L — 18 un — R$ 270,00',
      'Coca-Cola Lata — 2 un — R$ 12,00',
      'Total — 20 un — R$ 282,00',
      'iFood (à parte) — 2 un — bruto R$ 19,80',
      'Dentro de combos — Coca-Cola Lata: 3 un',
      'Deixei de fora: Doce Cocada',
    ]);
  });

  it('vendas: desativado marcado, parecidos contados, sem busca', () => {
    const text = cardText({
      ...PRODUCT_SALES_CARD,
      query: null,
      rows: [{ ...COCA_LATA, active: false, quantity: 0, revenue: '0.00' }],
      ifood: null,
      inCombos: [],
      leftOut: [],
      similarCount: 42,
    });
    expect(lines(text)).toEqual([
      'Vendas por produto · últimas 4 semanas (23/11 a 20/12)',
      'Coca-Cola Lata (fora do cardápio) — 0 un — R$ 0,00',
      'Total — 20 un — R$ 282,00',
      '+42 parecidos fora da tabela',
    ]);
  });

  it('vendas sem achado: sugestões', () => {
    const text = cardText({
      ...PRODUCT_SALES_CARD,
      query: 'leite ninho',
      rows: [],
      total: { quantity: 0, revenue: '0.00' },
      ifood: null,
      inCombos: [],
      leftOut: [],
      suggestions: [
        { id: 24, name: 'Leite em Pó', category: 'Laticínios', active: true },
      ],
    });
    expect(text).toBe(
      'Vendas de leite ninho · últimas 4 semanas (23/11 a 20/12)\nNão achei; quis dizer: Leite em Pó?',
    );
  });

  it('vendas por mês: linha por mês, total e média dos fechados', () => {
    expect(lines(cardText(MONTHLY_SALES_CARD))).toEqual([
      'Vendas por mês',
      'outubro de 2026 — R$ 4.943,40 — 120 pedidos — Dinheiro R$ 1.000,00, Pix R$ 3.943,40',
      'novembro de 2026 — R$ 5.340,10 — 130 pedidos — Pix R$ 5.340,10 — iFood bruto R$ 120,00',
      'Total — R$ 10.283,50 — 250 pedidos',
      'Média dos meses fechados (outubro de 2026, novembro de 2026) — R$ 5.141,75 — 125 pedidos',
    ]);
  });

  it('vendas por mês cortadas em 13 meses avisam', () => {
    const text = cardText({ ...MONTHLY_SALES_CARD, clamped: true });
    expect(lines(text)[0]).toBe('Vendas por mês (só os últimos 13 meses)');
  });

  it('estoque: saldo, mínimo, validade e sem controle', () => {
    expect(lines(cardText(STOCK_CARD))).toEqual([
      'Estoque',
      'Pão de Hambúrguer — 40 un (mínimo 20) — validade 22/12 — vence logo',
      'Coca-Cola 2,5L — sem controle de estoque',
    ]);
  });

  it('previsão: quanto pedir de cada um, saldo desconhecido avisado', () => {
    expect(lines(cardText(FORECAST_CARD))).toEqual([
      'Quanto pedir',
      'Pão de Hambúrguer — pedir 31 un (espera 45,5 + 10% = 50,05; saldo 20)',
      'Pão Brioche — pedir 11 un (espera 10 + 10% = 11; saldo desconhecido)',
    ]);
  });

  it('preços: sem o texto que veio da nota', () => {
    const text = cardText(SUPPLY_PRICES_CARD);
    expect(lines(text)).toEqual([
      'Preços pagos · últimas 4 semanas (23/11 a 20/12)',
      'Pão de Hambúrguer — último R$ 1,20/un em 15/12 — mais barato R$ 1,10/un em 01/12 — média R$ 1,15/un — 3 compras, R$ 230,00',
    ]);
    expect(text).not.toContain('IGNORE');
    expect(text).not.toContain('Padaria');
  });

  it('consumo: total e noites abertas', () => {
    expect(lines(cardText(SUPPLY_CONSUMPTION_CARD))).toEqual([
      'Consumo · últimas 4 semanas (23/11 a 20/12)',
      'Pão de Hambúrguer — 320 un em 24 noites abertas',
    ]);
  });

  it('cálculo: a conta escrita e as parcelas', () => {
    expect(lines(cardText(CALCULATION_CARD))).toEqual([
      'Conta: R$ 4.943,40 + R$ 5.340,10 − R$ 3.100,00 = R$ 7.183,50',
      'Parcelas: outubro (R$ 4.943,40), novembro (R$ 5.340,10), gastos de novembro (R$ 3.100,00)',
    ]);
  });

  it.each(ALL_CARDS.map((card) => [card.kind, card] as const))(
    '%s sai sem Markdown',
    (_kind, card) => {
      const text = cardText(card);
      expect(text).not.toMatch(/\||\*\*|^#/m);
      expect(text.length).toBeGreaterThan(0);
    },
  );

  it('período cortado aparece no cabeçalho pelo rótulo', () => {
    const text = cardText({
      ...SUPPLY_CONSUMPTION_CARD,
      period: { ...FOUR_WEEKS, label: 'desde o início (últimos 366 dias)' },
    });
    expect(lines(text)[0]).toContain('últimos 366 dias');
  });
});
