import { resolvePeriod } from './periods.js';

const TODAY = '2026-12-11';

describe('resolvePeriod', () => {
  it.each([
    ['hoje', '2026-12-11', '2026-12-11'],
    ['ontem', '2026-12-10', '2026-12-10'],
    ['ultimos_7_dias', '2026-12-05', '2026-12-11'],
    ['ultimas_4_semanas', '2026-11-14', '2026-12-11'],
    ['este_mes', '2026-12-01', '2026-12-11'],
    ['mes_passado', '2026-11-01', '2026-11-30'],
  ] as const)('%s → %s a %s', (preset, from, to) => {
    expect(resolvePeriod({ preset }, TODAY)).toEqual({ from, to });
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
