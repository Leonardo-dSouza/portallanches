import { describe, expect, it } from 'vitest';
import {
  monthKeyOf,
  monthLabel,
  monthRange,
  shiftMonthKey,
} from './month-range';

describe('month-range', () => {
  it('período do mês: do dia 1 ao último dia', () => {
    expect(monthRange('2026-10')).toEqual({
      from: '2026-10-01',
      to: '2026-10-31',
    });
    expect(monthRange('2026-02')).toEqual({
      from: '2026-02-01',
      to: '2026-02-28',
    });
    expect(monthRange('2028-02')).toEqual({
      from: '2028-02-01',
      to: '2028-02-29',
    });
  });

  it('volta e avança meses atravessando o ano', () => {
    expect(shiftMonthKey('2027-01', -1)).toBe('2026-12');
    expect(shiftMonthKey('2026-12', 1)).toBe('2027-01');
    expect(shiftMonthKey('2026-11', -13)).toBe('2025-10');
  });

  it('rótulo curto do botão', () => {
    expect(monthLabel('2026-11')).toBe('Nov 2026');
    expect(monthLabel('2027-01')).toBe('Jan 2027');
  });

  it('mês de uma data local', () => {
    expect(monthKeyOf(new Date(2026, 8, 22))).toBe('2026-09');
  });
});
