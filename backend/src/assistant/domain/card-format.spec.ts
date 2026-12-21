import { brl, dayMonth, formatQuantity, periodHeader } from './card-format.js';

describe('card-format', () => {
  it.each([
    ['7183.50', 'R$ 7.183,50'],
    ['0.00', 'R$ 0,00'],
    ['19.8', 'R$ 19,80'],
    ['-5.00', '-R$ 5,00'],
  ])('brl(%s) → %s', (money, expected) => {
    expect(brl(money)).toBe(expected);
  });

  it.each([
    [18, '18'],
    ['40.000', '40'],
    [45.5, '45,5'],
    [1234.25, '1.234,25'],
  ])('formatQuantity(%s) → %s', (value, expected) => {
    expect(formatQuantity(value)).toBe(expected);
  });

  it('dia e mês com zero à esquerda', () => {
    expect(dayMonth('2026-01-05')).toBe('05/01');
  });

  it('cabeçalho do período com as datas, sem repetir quando o rótulo já é a data', () => {
    const base = { from: '2026-11-23', to: '2026-12-20', clamped: false };
    expect(periodHeader({ ...base, label: 'últimas 4 semanas' })).toBe(
      'últimas 4 semanas (23/11 a 20/12)',
    );
    expect(periodHeader({ ...base, label: '23/11 a 20/12' })).toBe(
      '23/11 a 20/12',
    );
  });
});
