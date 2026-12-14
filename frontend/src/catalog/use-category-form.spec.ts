import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { CategoryInput, ProductApi } from '../api/product-api';
import type { ProductCategory } from '../api/types';
import { useCategoryEdit, useNewCategory } from './use-category-form';
import type { RowContext } from './use-row-action';

const category = (
  id: number,
  name: string,
  sortOrder: number,
): ProductCategory => ({
  id,
  name,
  sortOrder,
  active: true,
  addonCategoryId: null,
  choiceCategoryId: null,
  fixedCostPercent: '41.07',
  profitPercent: '16',
});

const LANCHES = category(1, 'Lanches', 1);
const COMBOS = category(2, 'Combos', 2);

/** O servidor das categorias: guarda o que foi gravado e ordenado. */
class FakeCategorySaver implements Pick<
  ProductApi,
  'updateCategory' | 'reorderCategories'
> {
  updates: [number, CategoryInput][] = [];
  orders: number[][] = [];
  async updateCategory(id: number, next: CategoryInput) {
    this.updates.push([id, next]);
    return { ...LANCHES, id, ...next, active: next.active ?? true };
  }
  async reorderCategories(ids: number[]) {
    this.orders.push(ids);
    return [];
  }
}

/** A aba atrás da linha: conta as gravações e guarda os avisos. */
class FakeRowContext implements RowContext {
  saved = 0;
  errors: string[] = [];
  onSaved = () => {
    this.saved += 1;
  };
  onError = (message: string) => {
    this.errors.push(message);
  };
}

function renderEdit(saver: FakeCategorySaver, context: FakeRowContext) {
  return renderHook(() =>
    useCategoryEdit({
      category: LANCHES,
      all: [LANCHES, COMBOS],
      products: saver,
      context,
    }),
  );
}

describe('useCategoryEdit', () => {
  it('abre com o nome e o PV gravados e grava o digitado mantendo o ativo', async () => {
    const saver = new FakeCategorySaver();
    const { result } = renderEdit(saver, new FakeRowContext());
    act(() => result.current.startEditing());
    expect(result.current.text).toEqual({
      name: 'Lanches',
      fixedCost: '41,07',
      profit: '16',
    });

    act(() => result.current.setText('profit', '20'));
    await act(() => result.current.save());
    expect(saver.updates).toEqual([
      [
        1,
        {
          name: 'Lanches',
          active: true,
          fixedCostPercent: '41.07',
          profitPercent: '20',
        },
      ],
    ]);
    expect(result.current.editing).toBe(false);
  });

  it('PV pela metade avisa e não grava', async () => {
    const saver = new FakeCategorySaver();
    const context = new FakeRowContext();
    const { result } = renderEdit(saver, context);
    act(() => result.current.startEditing());
    act(() => result.current.setText('profit', ''));
    await act(() => result.current.save());
    expect(context.errors).toHaveLength(1);
    expect(saver.updates).toEqual([]);
    expect(result.current.editing).toBe(true);
  });

  it('descer grava a ordem nova; subir a primeira não existe; desativar grava', async () => {
    const saver = new FakeCategorySaver();
    const context = new FakeRowContext();
    const { result } = renderEdit(saver, context);
    expect(result.current.move(-1)).toBeNull();
    await act(async () => result.current.move(1)?.());
    expect(saver.orders).toEqual([[2, 1]]);

    await act(() => result.current.toggleActive());
    expect(saver.updates).toEqual([[1, { name: 'Lanches', active: false }]]);
    expect(context.saved).toBe(2);
  });
});

describe('useNewCategory', () => {
  it('cria, limpa os campos e avisa quem foca o nome', async () => {
    const created: CategoryInput[] = [];
    let focused = 0;
    const { result } = renderHook(() =>
      useNewCategory(
        new FakeRowContext(),
        async (input) => created.push(input),
        () => (focused += 1),
      ),
    );
    act(() => result.current.setText('name', 'Porções'));
    await act(() => result.current.submit());
    expect(created).toEqual([
      { name: 'Porções', fixedCostPercent: null, profitPercent: null },
    ]);
    expect(result.current.text.name).toBe('');
    expect(focused).toBe(1);
  });

  it('nome vazio avisa e não cria', async () => {
    const context = new FakeRowContext();
    const { result } = renderHook(() =>
      useNewCategory(
        context,
        async () => null,
        () => null,
      ),
    );
    await act(() => result.current.submit());
    expect(context.errors[0]).toMatch(/nome da categoria/);
  });
});
