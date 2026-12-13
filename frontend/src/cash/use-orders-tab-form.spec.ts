import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { orderFixture } from '../test-support/order-fixture';
import { useOrdersTabForm } from './use-orders-tab-form';

/** A aba que recarrega o dia depois de salvar. */
class FakeDayReload {
  calls = 0;
  run = () => {
    this.calls += 1;
  };
}

function renderForm() {
  const reload = new FakeDayReload();
  const hook = renderHook(() => useOrdersTabForm(reload.run));
  return { ...hook, reload };
}

describe('useOrdersTabForm', () => {
  it('começa na comanda nova, sem pedido marcado', () => {
    const { result } = renderForm();
    expect(result.current.formKey).toBe('novo');
    expect(result.current.editingId).toBeNull();
  });

  it('editar e acrescentar se excluem e trocam a chave da comanda', () => {
    const { result } = renderForm();
    act(() => result.current.startEdit(orderFixture({ id: 7 })));
    expect(result.current.formKey).toBe('edit-7');
    expect(result.current.editingId).toBe(7);

    act(() => result.current.startAdd(orderFixture({ id: 9 })));
    expect(result.current.editing).toBeNull();
    expect(result.current.formKey).toBe('add-9');
    expect(result.current.editingId).toBe(9);
  });

  it('salvar volta à comanda nova e recarrega; cancelar só volta', () => {
    const { result, reload } = renderForm();
    act(() => result.current.startEdit(orderFixture({ id: 7 })));
    act(() => result.current.cancel());
    expect(result.current.formKey).toBe('novo');
    expect(reload.calls).toBe(0);

    act(() => result.current.startAdd(orderFixture({ id: 9 })));
    act(() => result.current.saved());
    expect(result.current.adding).toBeNull();
    expect(reload.calls).toBe(1);
  });
});
