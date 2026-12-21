import type { MonthRow } from '../contracts/answer-parts.js';
import {
  closedMonths,
  MAX_MONTHS,
  monthlyTotals,
  requestedMonths,
} from './monthly-sales.js';

const TODAY = '2026-12-20';

const month = (name: string, revenue: string, orders: number): MonthRow => ({
  month: name,
  revenue,
  orders,
  byPayment: [],
  ifoodGross: '0.00',
});

describe('closedMonths', () => {
  it('set..dez com primeira venda em 12/09: só outubro e novembro entram na média', () => {
    const months = ['2026-09', '2026-10', '2026-11', '2026-12'];

    expect(closedMonths(months, TODAY, '2026-09-12')).toEqual([
      '2026-10',
      '2026-11',
    ]);
  });

  it('primeira venda num dia 1 deixa o mês dela completo; meses antes dela ficam fora', () => {
    const months = ['2026-08', '2026-09', '2026-10'];

    expect(closedMonths(months, TODAY, '2026-09-01')).toEqual([
      '2026-09',
      '2026-10',
    ]);
  });

  it('sem venda nenhuma: nenhum mês fechado', () => {
    expect(closedMonths(['2026-11'], TODAY, null)).toEqual([]);
  });
});

describe('requestedMonths', () => {
  it('sem nada: os últimos 6 meses até o atual', () => {
    expect(requestedMonths({}, TODAY, null)).toEqual({
      months: [
        '2026-07',
        '2026-08',
        '2026-09',
        '2026-10',
        '2026-11',
        '2026-12',
      ],
      clamped: false,
    });
  });

  it('15 meses pedidos: fica com os últimos 13 e avisa', () => {
    const result = requestedMonths(
      { deMes: '2025-10', ateMes: '2026-12' },
      TODAY,
      null,
    );

    expect(MAX_MONTHS).toBe(13);
    expect(result.months).toHaveLength(13);
    expect(result.months[0]).toBe('2025-12');
    expect(result.clamped).toBe(true);
  });

  it('só deMes vai até o mês atual; só ateMes volta 6 meses', () => {
    expect(requestedMonths({ deMes: '2026-10' }, TODAY, null).months).toEqual([
      '2026-10',
      '2026-11',
      '2026-12',
    ]);
    expect(requestedMonths({ ateMes: '2026-08' }, TODAY, null).months).toEqual([
      '2026-03',
      '2026-04',
      '2026-05',
      '2026-06',
      '2026-07',
      '2026-08',
    ]);
  });

  it('desde o início: do mês da primeira venda até o atual', () => {
    const result = requestedMonths({ desdeOInicio: true }, TODAY, '2026-09-12');

    expect(result.months).toEqual(['2026-09', '2026-10', '2026-11', '2026-12']);
  });

  it('desde o início sem venda nenhuma: erro com o dia de hoje', () => {
    expect(() => requestedMonths({ desdeOInicio: true }, TODAY, null)).toThrow(
      'Série desde o início sem venda registrada até 2026-12-20: esperado um intervalo de meses',
    );
  });

  it('de depois de até, ou mês que não começou: erro com o que veio', () => {
    expect(() =>
      requestedMonths({ deMes: '2026-11', ateMes: '2026-10' }, TODAY, null),
    ).toThrow(
      'Meses invertidos (deMes 2026-11, ateMes 2026-10): esperado deMes até ateMes',
    );
    expect(() => requestedMonths({ ateMes: '2027-01' }, TODAY, null)).toThrow(
      /2027-01 ainda não começou/,
    );
  });
});

describe('monthlyTotals', () => {
  it('total é a soma exata dos meses; média só dos fechados, arredondada', () => {
    const rows = [
      month('2026-09', '1000.00', 30),
      month('2026-10', '3000.01', 101),
      month('2026-11', '2000.00', 90),
      month('2026-12', '500.00', 20),
    ];

    const result = monthlyTotals(rows, ['2026-10', '2026-11']);

    expect(result.total).toEqual({ revenue: '6500.01', orders: 241 });
    expect(result.closedMonthsAverage).toEqual({
      revenue: '2500.01',
      orders: 96,
    });
  });

  it('sem mês fechado: média null', () => {
    const result = monthlyTotals([month('2026-12', '10.00', 1)], []);

    expect(result.closedMonthsAverage).toBeNull();
  });
});
