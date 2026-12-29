import { toCents } from '../../common/money.js';
import { detailsOf, lineOf } from '../bot-actions-fakes.fixture.js';
import { linePaid, needsLineAmounts, paidCents } from './expense-money.js';

const SUPPLY = { id: 1, name: 'Coca-Cola 2L' };

/** Sorteio repetível: a mesma semente dá sempre os mesmos casos. */
function* draws(seed: number): Generator<number, never> {
  let state = seed;
  for (;;) {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    yield state;
  }
}

describe('linePaid', () => {
  it('em 1.000 compras sorteadas, as linhas somam exatamente o pago', () => {
    const random = draws(20261228);
    const between = (min: number, max: number) =>
      min + (random.next().value % (max - min + 1));
    for (let round = 0; round < 1000; round += 1) {
      const cents = Array.from({ length: between(2, 10) }, () =>
        between(1, 50_000),
      );
      const total = cents.reduce((sum, value) => sum + value, 0);
      const details = detailsOf({
        lines: cents.map((c) => lineOf({ amount: (c / 100).toFixed(2) })),
        amount: (total / 100).toFixed(2),
        discount: (
          between(1, Math.max(1, Math.floor(total / 2))) / 100
        ).toFixed(2),
      });
      const paid = linePaid(details).map((money) => toCents(money ?? '0'));
      expect(paid.reduce((sum, c) => sum + c, 0)).toBe(paidCents(details));
    }
  });

  it('com "paguei", cada valor já é o pago', () => {
    const lines = [lineOf({ amount: '60.00' }), lineOf({ amount: '20.00' })];
    const money = { lines, amount: '80.00', discount: '10.00' };
    expect(linePaid(detailsOf({ ...money, amountIs: 'paid' }))).toEqual([
      '60.00',
      '20.00',
    ]);
    expect(linePaid(detailsOf(money))).toEqual(['52.50', '17.50']);
  });

  it('só com o total, nenhuma linha tem valor', () => {
    const lines = [lineOf(), lineOf()];
    expect(linePaid(detailsOf({ lines }))).toEqual([null, null]);
  });
});

describe('needsLineAmounts', () => {
  const supply = lineOf({ supply: SUPPLY });
  it.each([
    ['um insumo no meio de outros', [supply, lineOf()], true],
    [
      'um insumo e valores ditos',
      [{ ...supply, amount: '5.00' }, lineOf({ amount: '3.00' })],
      false,
    ],
    ['dois insumos', [supply, supply, lineOf()], false],
    ['nenhum insumo', [lineOf(), lineOf()], false],
    ['uma linha', [supply], false],
  ])('%s', (_name, lines, expected) => {
    expect(needsLineAmounts({ lines })).toBe(expected);
  });
});
