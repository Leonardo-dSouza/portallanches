import { ToolInputError } from '../contracts/tool-input-error.js';
import {
  limitDays,
  monthName,
  monthRange,
  resolveAnswerPeriod,
  resolvePeriod,
  shiftMonth,
} from './periods.js';

const TODAY = '2026-12-11';

describe('limitDays', () => {
  const month = {
    from: '2026-10-01',
    to: '2026-10-31',
    label: 'outubro de 2026',
    clamped: false,
  };

  it('mês de 31 dias cabe: volta igual', () => {
    expect(limitDays(month, 31)).toBe(month);
  });

  it('um dia a mais corta o começo e troca o rótulo', () => {
    expect(limitDays({ ...month, from: '2026-09-30' }, 31)).toEqual({
      from: '2026-10-01',
      to: '2026-10-31',
      label: 'últimos 31 dias do período',
      clamped: true,
    });
  });
});

describe('resolvePeriod', () => {
  it.each([
    ['hoje', '2026-12-11', '2026-12-11'],
    ['ontem', '2026-12-10', '2026-12-10'],
    ['ultimos_7_dias', '2026-12-05', '2026-12-11'],
    ['esta_semana', '2026-12-07', '2026-12-11'],
    ['semana_passada', '2026-11-30', '2026-12-06'],
    ['ultimas_4_semanas', '2026-11-14', '2026-12-11'],
    ['este_mes', '2026-12-01', '2026-12-11'],
    ['mes_passado', '2026-11-01', '2026-11-30'],
  ] as const)('%s → %s a %s', (preset, from, to) => {
    expect(resolvePeriod({ preset }, TODAY)).toEqual({ from, to });
  });

  it('a semana vai de segunda a domingo: no domingo ainda é a mesma, na segunda começa outra', () => {
    expect(resolvePeriod({ preset: 'esta_semana' }, '2026-12-13')).toEqual({
      from: '2026-12-07',
      to: '2026-12-13',
    });
    expect(resolvePeriod({ preset: 'esta_semana' }, '2026-12-14')).toEqual({
      from: '2026-12-14',
      to: '2026-12-14',
    });
    expect(resolvePeriod({ preset: 'semana_passada' }, '2026-12-14')).toEqual({
      from: '2026-12-07',
      to: '2026-12-13',
    });
  });

  it('mês passado em janeiro volta para dezembro do ano anterior', () => {
    expect(resolvePeriod({ preset: 'mes_passado' }, '2027-01-05')).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
    });
  });

  it('intervalo vale como veio; invertido ou maior que 366 dias é erro com as datas', () => {
    expect(
      resolvePeriod({ de: '2026-10-01', ate: '2026-10-31' }, TODAY),
    ).toEqual({
      from: '2026-10-01',
      to: '2026-10-31',
    });
    expect(() =>
      resolvePeriod({ de: '2026-10-31', ate: '2026-10-01' }, TODAY),
    ).toThrow('de 2026-10-31 a 2026-10-01');
    expect(() =>
      resolvePeriod({ de: '2025-01-01', ate: '2026-10-01' }, TODAY),
    ).toThrow('366 dias');
  });
});

describe('resolvePeriod com mês e desde o início', () => {
  it('mês sem ano vira o mais recente que já começou', () => {
    expect(resolvePeriod({ mes: 11 }, TODAY)).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
    });
  });

  it('desde o início, sem a data da primeira venda, vale os últimos 366 dias', () => {
    expect(resolvePeriod({ preset: 'desde_o_inicio' }, TODAY)).toEqual({
      from: '2025-12-11',
      to: TODAY,
    });
  });
});

describe('resolveAnswerPeriod', () => {
  const HOJE = '2026-12-20';

  it('sem período: últimas 4 semanas, decidido no código', () => {
    expect(resolveAnswerPeriod(undefined, HOJE, null)).toEqual({
      from: '2026-11-23',
      to: '2026-12-20',
      label: 'últimas 4 semanas',
      clamped: false,
    });
  });

  it.each([
    [{ mes: 11 }, '2027-01-10', '2026-11-01', '2026-11-30', 'novembro de 2026'],
    [{ mes: 12 }, HOJE, '2026-12-01', '2026-12-20', 'dezembro de 2026'],
    [{ mes: 1 }, HOJE, '2026-01-01', '2026-01-31', 'janeiro de 2026'],
    [
      { mes: 2, ano: 2026 },
      HOJE,
      '2026-02-01',
      '2026-02-28',
      'fevereiro de 2026',
    ],
  ])('mês %j em %s → %s a %s', (input, today, from, to, label) => {
    expect(resolveAnswerPeriod(input, today, null)).toEqual({
      from,
      to,
      label,
      clamped: false,
    });
  });

  it('mês que ainda não começou é erro com o mês', () => {
    expect(() =>
      resolveAnswerPeriod({ mes: 1, ano: 2027 }, HOJE, null),
    ).toThrow(/2027-01.*ainda não começou/);
  });

  it('desde o início: da primeira venda até hoje', () => {
    expect(
      resolveAnswerPeriod({ preset: 'desde_o_inicio' }, HOJE, '2026-09-12'),
    ).toEqual({
      from: '2026-09-12',
      to: HOJE,
      label: 'desde o início',
      clamped: false,
    });
  });

  it('desde o início acima de 366 dias corta e avisa', () => {
    expect(
      resolveAnswerPeriod({ preset: 'desde_o_inicio' }, HOJE, '2025-06-01'),
    ).toMatchObject({ from: '2025-12-20', to: HOJE, clamped: true });
  });

  it('desde o início sem venda nenhuma é erro de entrada', () => {
    const run = () =>
      resolveAnswerPeriod({ preset: 'desde_o_inicio' }, HOJE, null);
    expect(run).toThrow(ToolInputError);
    expect(run).toThrow('sem venda registrada');
  });

  it.each([
    [{ preset: 'esta_semana' } as const, 'esta semana'],
    [{ de: '2026-10-01', ate: '2026-10-31' }, 'outubro de 2026'],
    [{ de: '2026-10-05', ate: '2026-10-18' }, '05/10 a 18/10'],
  ])('rótulo de %j: %s', (input, label) => {
    expect(resolveAnswerPeriod(input, HOJE, null).label).toBe(label);
  });
});

describe('monthRange', () => {
  it('mês fechado vai até o último dia; o atual, até hoje', () => {
    expect(monthRange('2026-11', '2026-12-20')).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
    });
    expect(monthRange('2026-12', '2026-12-20')).toEqual({
      from: '2026-12-01',
      to: '2026-12-20',
    });
  });
});

describe('shiftMonth e monthName', () => {
  it.each([
    ['2027-01', -1, '2026-12'],
    ['2026-12', 1, '2027-01'],
    ['2026-12', -5, '2026-07'],
    ['2026-03', -15, '2024-12'],
  ])('%s %i → %s', (month, delta, expected) => {
    expect(shiftMonth(month, delta)).toBe(expected);
  });

  it('nome do mês', () => {
    expect(monthName('2026-03')).toBe('março');
  });
});
