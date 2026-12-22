import { allowanceWarning, freeMonthStart } from './free-allowance.js';

const WARNING =
  'Aviso: o bot passou de 800 das 1.000 mensagens grátis deste mês. Em 1.000 ele para até o mês virar.';

describe('allowanceWarning', () => {
  it('avisa só na resposta que passa de 800', () => {
    expect(allowanceWarning(799, 1)).toBeNull();
    expect(allowanceWarning(800, 1)).toBe(WARNING);
    expect(allowanceWarning(801, 1)).toBeNull();
    expect(allowanceWarning(799, 3)).toBe(WARNING);
  });
});

describe('freeMonthStart', () => {
  const startOf = (iso: string) =>
    freeMonthStart(new Date(iso), 'America/Sao_Paulo').toISOString();

  it('dia 1 à meia-noite de Brasília', () => {
    expect(startOf('2026-12-22T18:00:00Z')).toBe('2026-12-01T03:00:00.000Z');
  });

  it('nas 3 horas em que o UTC já virou o mês, ainda é o mês anterior', () => {
    expect(startOf('2027-01-01T02:59:00Z')).toBe('2026-12-01T03:00:00.000Z');
    expect(startOf('2027-01-01T03:00:00Z')).toBe('2027-01-01T03:00:00.000Z');
  });
});
