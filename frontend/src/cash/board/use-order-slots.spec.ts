import { act, renderHook } from '@testing-library/react';
import { orderFixture } from '../../test-support/order-fixture';
import { useOrderSlots } from './use-order-slots';

const eight = orderFixture({ id: 8, dayNumber: 8 });
const nine = orderFixture({ id: 9, dayNumber: 9 });

function slots(night = '2026-09-22') {
  return renderHook(({ date }) => useOrderSlots(date), {
    initialProps: { date: night },
  });
}

describe('useOrderSlots', () => {
  it('começa em pedido novo; Editar e Adicionar trocam o alvo', () => {
    const { result } = slots();
    expect(result.current.target).toEqual({ mode: 'new' });
    act(() => result.current.startEdit(eight, 'board'));
    expect(result.current.target).toEqual({ mode: 'edit', order: eight });
    act(() => result.current.startAdd(nine, 'list'));
    expect(result.current.target).toEqual({ mode: 'add', order: nine });
  });

  it('finish volta ao pedido novo e diz de onde a edição veio', () => {
    const { result } = slots();
    act(() => result.current.startEdit(eight, 'list'));
    let from: string | null = null;
    act(() => {
      from = result.current.finish();
    });
    expect(from).toBe('list');
    expect(result.current.target).toEqual({ mode: 'new' });
    expect(result.current.finish()).toBeNull();
  });

  it('o salvar atrasado de uma edição não fecha a que a substituiu', () => {
    const { result } = slots();
    act(() => result.current.startEdit(eight, 'board'));
    const finishEight = result.current.finish;
    act(() => result.current.startEdit(nine, 'board'));
    act(() => void finishEight());
    expect(result.current.target).toEqual({ mode: 'edit', order: nine });
  });

  it('noite nova: a edição da noite anterior não vale mais', () => {
    const { result, rerender } = slots();
    act(() => result.current.startEdit(eight, 'board'));
    rerender({ date: '2026-09-23' });
    expect(result.current.target).toEqual({ mode: 'new' });
  });
});
