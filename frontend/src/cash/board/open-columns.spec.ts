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
    const columns = { delivery: [], counter: [order] };
    expect(openColumns(columns, NONE, false)).toEqual({
      delivery: false,
      counter: true,
      due: false,
    });
  });

  it('A receber abre com conta de balcão ou dinheiro com o motoboy', () => {
    const empty = { delivery: [], counter: [] };
    const debt = { order, cents: 100, partial: false };
    expect(openColumns(empty, { ...NONE, counter: [order] }, false).due).toBe(
      true,
    );
    expect(openColumns(empty, { ...NONE, courier: [debt] }, false).due).toBe(
      true,
    );
  });
});

describe('openColumns: Balcão vazio (2026-12-29)', () => {
  it.each([
    ['poucas entregas: fica aberto', [order], false, true],
    ['Entrega larga: recolhe', [order], true, false],
    ['nenhuma entrega: recolhe', [], false, false],
  ])('%s', (_case, delivery, wide, isOpen) => {
    const columns = { delivery, counter: [] };
    expect(openColumns(columns, NONE, wide).counter).toBe(isOpen);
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
