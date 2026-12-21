import { nextDateOf, weekdayLabel, weekdayName } from './weekdays.js';

describe('weekdays', () => {
  it('nome sem acento pelo índice de weekdayOf', () => {
    expect(weekdayName(0)).toBe('domingo');
    expect(weekdayName(6)).toBe('sabado');
  });

  it('nome como se escreve, para o texto do cartão', () => {
    expect(['terca', 'sabado', 'sexta'].map(weekdayLabel)).toEqual([
      'terça',
      'sábado',
      'sexta',
    ]);
  });

  it('próxima data do dia, hoje incluso (quarta 16/12)', () => {
    expect(nextDateOf('sexta', '2026-12-16')).toBe('2026-12-18');
    expect(nextDateOf('quarta', '2026-12-16')).toBe('2026-12-16');
    expect(nextDateOf('terca', '2026-12-16')).toBe('2026-12-22');
  });
});
