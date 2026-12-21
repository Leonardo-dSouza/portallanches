// Cartões de exemplo (catálogo sintético) para os testes da aba Assistente: mesmo formato que o backend grava.
import type { AnswerCard, AnswerOption } from '../api/assistant-card-types';
import type { AssistantMessage, SupplyForecast } from '../api/assistant-types';

/** Previsão de pão para sexta 18/12: 40 esperados, 44 com a folga, 4 no estoque, pedir 40. */
export const PAO_FORECAST: SupplyForecast = {
  supplyId: 10,
  supplyName: 'Pão de hambúrguer',
  countUnit: 'un',
  days: [
    {
      businessDate: '2026-12-18',
      weekday: 'sexta',
      samples: [{ businessDate: '2026-12-11', quantity: 40 }],
      average: 40,
    },
  ],
  expected: 40,
  marginPercent: 10,
  withMargin: 44,
  balance: 4,
  balanceKnown: true,
  toOrder: 40,
};

const period = (
  id: string,
  label: string,
  de: string,
  ate: string,
  relative: boolean,
): AnswerOption => ({
  id,
  kind: 'period',
  label,
  period: { de, ate },
  relative,
  createdOn: '2026-12-16',
});

/** Botões de período de um cartão feito em 16/12/2026 (quarta). */
export const PERIOD_OPTIONS: AnswerOption[] = [
  period('esta_semana', 'Esta semana', '2026-12-14', '2026-12-16', true),
  period(
    'ultimas_4_semanas',
    'Últimas 4 semanas',
    '2026-11-19',
    '2026-12-16',
    true,
  ),
  period('mes-2026-12', 'Dezembro', '2026-12-01', '2026-12-16', true),
  period('mes-2026-11', 'Novembro', '2026-11-01', '2026-11-30', false),
  { id: 'custom', kind: 'custom_period', label: 'Outro período…' },
];

/** "Quantas cocas vendi?" nas últimas 4 semanas: duas linhas, iFood à parte, cocada de fora. */
export const SALES_CARD: AnswerCard = {
  kind: 'product_sales',
  query: 'cocas',
  period: {
    from: '2026-11-19',
    to: '2026-12-16',
    label: 'últimas 4 semanas',
    clamped: false,
  },
  rows: [
    {
      id: 5,
      name: 'Coca-Cola 2L',
      category: 'Refrigerantes',
      active: true,
      quantity: 18,
      revenue: '270.00',
    },
    {
      id: 1,
      name: 'Coca-Cola Lata',
      category: 'Refrigerantes',
      active: true,
      quantity: 2,
      revenue: '12.00',
    },
  ],
  total: { quantity: 20, revenue: '282.00' },
  ifood: { quantity: 2, revenue: '19.80' },
  inCombos: [{ productId: 1, quantity: 3, combos: ['Combo 01'] }],
  similarCount: 0,
  leftOut: [{ id: 9, name: 'Doce Cocada', category: 'Doces', active: true }],
  suggestions: [],
  v: 1,
  options: [
    ...PERIOD_OPTIONS,
    {
      id: 'include',
      kind: 'include',
      label: 'Incluir Doce Cocada',
      productIds: [5, 1, 9],
    },
  ],
  source: { runId: 5, stepIndex: 1 },
};

/** O cartão de "quanto pedir" de pão, sem botões. */
export const PAO_FORECAST_CARD: AnswerCard = {
  kind: 'forecast',
  rows: [PAO_FORECAST],
  v: 1,
  options: [],
  source: { runId: 6, stepIndex: 1 },
};

/**
 * Mensagem gravada com os campos que o teste não cita no padrão (sem fontes, cartões nem execução).
 *
 * @example savedMessage({ id: 1, role: 'USER', content: 'oi' })
 */
export function savedMessage(
  fields: Pick<AssistantMessage, 'id' | 'role' | 'content'> &
    Partial<AssistantMessage>,
): AssistantMessage {
  return {
    sources: [],
    cards: [],
    unverified: [],
    runId: null,
    refineOf: null,
    createdAt: '2026-12-16T22:00:00.000Z',
    ...fields,
  };
}
