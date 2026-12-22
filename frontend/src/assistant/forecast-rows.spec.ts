import { describe, expect, it } from 'vitest';
import { PAO_FORECAST } from '../test-support/fake-assistant-cards';
import { formatCount, forecastRows } from './forecast-rows';
import { titleOf } from './conversation-title';

describe('forecastRows', () => {
  it('cada dia com a média, depois o esperado, a folga e o saldo descontado', () => {
    expect(forecastRows(PAO_FORECAST)).toEqual([
      { label: 'Sexta 18/12, média de 1 semana', value: '40 un' },
      { label: 'Esperado', value: '40 un' },
      { label: 'Folga de 10%', value: '44 un' },
      { label: 'Saldo no estoque', value: '− 4 un' },
    ]);
  });

  it('dia sem histórico e insumo sem controle de estoque', () => {
    const forecast = {
      ...PAO_FORECAST,
      days: [{ ...PAO_FORECAST.days[0], samples: [], average: null }],
      balanceKnown: false,
      balance: 0,
    };

    const rows = forecastRows(forecast);

    expect(rows[0]).toEqual({ label: 'Sexta 18/12', value: 'sem histórico' });
    expect(rows.at(-1)?.value).toBe('sem controle de estoque (conta com 0)');
  });

  it('saldo negativo não aumenta o pedido: conta como 0', () => {
    const rows = forecastRows({ ...PAO_FORECAST, balance: -3 });

    expect(rows.at(-1)?.value).toBe('− 0 un');
  });
});

describe('formatCount', () => {
  it('vírgula decimal e até 2 casas', () => {
    expect(formatCount(2.5)).toBe('2,5');
    expect(formatCount(1.23456)).toBe('1,23');
    expect(formatCount(1200)).toBe('1.200');
  });
});

describe('titleOf', () => {
  it('conversa sem pergunta ainda tem um nome na lista', () => {
    const summary = {
      id: 1,
      title: null,
      channel: 'TAB' as const,
      lastMessageAt: '',
    };

    expect(titleOf(summary)).toBe('Conversa sem pergunta');
    expect(titleOf({ ...summary, title: 'quanto pão?' })).toBe('quanto pão?');
  });
});
