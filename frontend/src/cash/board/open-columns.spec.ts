import { orderFixture } from '../../test-support/order-fixture';
import {
  closedColumns,
  isAnyOpen,
  isSameColumns,
  openColumns,
} from './open-columns';

const order = orderFixture({ id: 1 });
const NONE = { counter: [], courier: [] };

describe('openColumns', () => {
  it('abre só a coluna que tem algo', () => {
    expect(openColumns({ delivery: [], counter: [order] }, NONE)).toEqual({
      delivery: false,
      counter: true,
      due: false,
    });
  });

  it('A receber abre com conta de balcão ou dinheiro com o motoboy', () => {
    const empty = { delivery: [], counter: [] };
    const debt = { order, cents: 100, partial: false };
    expect(openColumns(empty, { ...NONE, counter: [order] }).due).toBe(true);
    expect(openColumns(empty, { ...NONE, courier: [debt] }).due).toBe(true);
  });
});

describe('ajudas das colunas', () => {
  const one = { delivery: false, counter: true, due: false };
  const none = { ...one, counter: false };

  it('diz as recolhidas, se alguma está aberta e se nada mudou', () => {
    expect(closedColumns(one)).toBe('delivery due');
    expect([isAnyOpen(one), isAnyOpen(none)]).toEqual([true, false]);
    expect(isSameColumns(one, { ...one })).toBe(true);
    expect(isSameColumns(one, none)).toBe(false);
  });
});
