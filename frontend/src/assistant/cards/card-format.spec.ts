import { describe, expect, it } from 'vitest';
import { monthName, periodDates, withUnit } from './card-format';

describe('formatos dos cartões', () => {
  it('datas do período no padrão dia/mês', () => {
    expect(
      periodDates({
        from: '2026-11-19',
        to: '2026-12-16',
        label: 'x',
        clamped: false,
      }),
    ).toBe('19/11 a 16/12');
  });

  it('mês por extenso com o ano', () => {
    expect(monthName('2026-01')).toBe('janeiro de 2026');
  });

  it('quantidade com a unidade, até 2 casas', () => {
    expect(withUnit('312.500', 'un')).toBe('312,5 un');
  });
});
