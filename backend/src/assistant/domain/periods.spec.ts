import { resolvePeriod } from './periods.js';

const TODAY = '2026-12-11';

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
