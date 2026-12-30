import { isOneTypoAway } from './one-typo.js';

describe('isOneTypoAway', () => {
  it.each([
    ['trocada', 'descknto'],
    ['faltando', 'descoto'],
    ['faltando no fim', 'descont'],
    ['sobrando', 'descconto'],
    ['sobrando no fim', 'descontos'],
    ['invertida', 'desocnto'],
    ['nenhuma', 'desconto'],
  ])('uma letra %s: %s', (_case, typed) => {
    expect(isOneTypoAway(typed, 'desconto')).toBe(true);
  });

  it.each(['descknt', 'dxscxnto', 'fora', '', 'desocnot'])(
    'mais de uma letra errada: %j',
    (typed) => {
      expect(isOneTypoAway(typed, 'desconto')).toBe(false);
    },
  );
});
