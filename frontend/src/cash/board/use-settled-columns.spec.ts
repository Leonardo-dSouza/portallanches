import { act, fireEvent, renderHook } from '@testing-library/react';
import type { OpenColumns } from './open-columns';
import { useSettledColumns } from './use-settled-columns';

const FULL: OpenColumns = { delivery: true, counter: true, due: true };
const NO_DELIVERY = { ...FULL, delivery: false };
const NONE: OpenColumns = { delivery: false, counter: false, due: false };

const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

function renderColumns(first: OpenColumns) {
  const { result, rerender } = renderHook(
    (open: OpenColumns) => useSettledColumns(open),
    { initialProps: first },
  );
  return { columns: result, change: rerender };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('useSettledColumns', () => {
  it('ao entrar no Quadro já vem arrumado', () => {
    expect(renderColumns(NO_DELIVERY).columns.current.shown).toEqual(
      NO_DELIVERY,
    );
  });

  it('a que esvaziou só recolhe depois de 1,5 s parado', () => {
    const { columns, change } = renderColumns(FULL);
    change(NO_DELIVERY);
    wait(1499);
    expect(columns.current.shown).toEqual(FULL);
    wait(1);
    expect(columns.current.shown).toEqual(NO_DELIVERY);
  });

  it.each(['pointerMove', 'pointerDown', 'keyDown', 'wheel'] as const)(
    '%s recomeça a espera',
    (event) => {
      const { columns, change } = renderColumns(FULL);
      change(NO_DELIVERY);
      wait(1000);
      fireEvent[event](document.body);
      wait(1000);
      expect(columns.current.shown).toEqual(FULL);
      wait(500);
      expect(columns.current.shown).toEqual(NO_DELIVERY);
    },
  );

  it('voltou a ter pedido antes da espera: nada muda', () => {
    const { columns, change } = renderColumns(FULL);
    change(NO_DELIVERY);
    wait(1000);
    change(FULL);
    wait(5000);
    expect(columns.current.shown).toEqual(FULL);
  });

  it('a recolhida que recebe pedido abre na hora, mesmo com o mouse andando (2026-12-29)', () => {
    const { columns, change } = renderColumns(NO_DELIVERY);
    fireEvent.pointerMove(document.body);
    change(FULL);
    expect(columns.current.shown).toEqual(FULL);
  });

  it('abrir uma não apressa a que esvaziou', () => {
    const { columns, change } = renderColumns(NO_DELIVERY);
    change({ ...FULL, counter: false });
    expect(columns.current.shown).toEqual(FULL);
    wait(1500);
    expect(columns.current.shown).toEqual({ ...FULL, counter: false });
  });

  it('com o quadro todo vazio, o primeiro pedido abre a coluna na hora', () => {
    const { columns, change } = renderColumns(NONE);
    change({ ...NONE, counter: true });
    expect(columns.current.shown.counter).toBe(true);
  });

  it('abrir e recolher à mão vale na hora', () => {
    const { columns } = renderColumns(NO_DELIVERY);
    act(() => columns.current.expand('delivery'));
    expect(columns.current.shown).toEqual(FULL);
    wait(5000);
    expect(columns.current.shown).toEqual(FULL);
    act(() => columns.current.collapse('delivery'));
    expect(columns.current.shown).toEqual(NO_DELIVERY);
  });

  it('aberta à mão, recebeu pedido e esvaziou: volta a recolher sozinha', () => {
    const { columns, change } = renderColumns(NO_DELIVERY);
    act(() => columns.current.expand('delivery'));
    change(FULL);
    change({ ...NO_DELIVERY });
    wait(1500);
    expect(columns.current.shown).toEqual(NO_DELIVERY);
  });
});
