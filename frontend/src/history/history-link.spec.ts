import {
  dayAnalyticsLink,
  expenseEditLink,
  linkedExpense,
  nightsLink,
  parseWeekdayParam,
  weekdayLinkLabel,
  weekdayTotalLabel,
} from './history-link';

describe('parseWeekdayParam', () => {
  it('0 a 6 viram número; ausente ou inválido = todos os dias', () => {
    expect(parseWeekdayParam('4')).toBe(4);
    expect(parseWeekdayParam('0')).toBe(0);
    expect(parseWeekdayParam(null)).toBeNull();
    expect(parseWeekdayParam('9')).toBeNull();
    expect(parseWeekdayParam('qui')).toBeNull();
  });
});

describe('dayAnalyticsLink', () => {
  it('a Análise de um dia só', () => {
    expect(dayAnalyticsLink('2026-09-22')).toBe(
      '/analise?de=2026-09-22&ate=2026-09-22',
    );
  });
});

describe('nightsLink', () => {
  it('a aba Noites da Análise no período e, se houver, no dia da semana', () => {
    const range = { from: '2026-09-01', to: '2026-09-30' };
    expect(nightsLink(range, 4)).toBe(
      '/analise?aba=noites&de=2026-09-01&ate=2026-09-30&dia=4',
    );
    expect(nightsLink(range, null)).toBe(
      '/analise?aba=noites&de=2026-09-01&ate=2026-09-30',
    );
  });
});

describe('rótulos do dia da semana no plural', () => {
  it('concordam com o dia (das quintas, dos sábados)', () => {
    expect(weekdayTotalLabel(4)).toBe('Total das quintas');
    expect(weekdayTotalLabel(6)).toBe('Total dos sábados');
    expect(weekdayLinkLabel(5)).toBe('Ver as sextas em Noites');
    expect(weekdayLinkLabel(0)).toBe('Ver os domingos em Noites');
  });
});

describe('expenseEditLink / linkedExpense', () => {
  it('ida e volta: a noite passada e o gasto', () => {
    const link = expenseEditLink('2026-12-03', 31);
    expect(link).toBe('/caixa?data=2026-12-03&gasto=31');
    const params = new URLSearchParams(link.split('?')[1]);
    expect(linkedExpense(params, '2026-12-04')).toEqual({
      date: '2026-12-03',
      expenseId: 31,
    });
  });

  it('hoje vira null e valores ruins são ignorados', () => {
    const params = new URLSearchParams('data=2026-12-04&gasto=abc');
    expect(linkedExpense(params, '2026-12-04')).toEqual({
      date: null,
      expenseId: null,
    });
    expect(
      linkedExpense(new URLSearchParams('data=ontem&gasto=-1'), '2026-12-04'),
    ).toEqual({ date: null, expenseId: null });
  });
});
