import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiContext } from '../api/api-context';
import { FakeApiClient } from '../test-support/fake-api-client';
import { createDefaultCostSheet } from '../test-support/fake-cost-routes';
import { createEmptyCostChanges } from './cost-draft';
import { SupplyCostPanel } from './SupplyCostPanel';
import { usageNamesOf } from './supply-cost-values';
import type { CostDraft } from './use-cost-draft';

function createMockDraft(overrides: Partial<CostDraft> = {}): CostDraft {
  const sheet = createDefaultCostSheet();
  return {
    sheet,
    changes: createEmptyCostChanges(),
    preview: null,
    changeCount: 0,
    setBasePrice: vi.fn(),
    setRecipe: vi.fn(),
    removeRecipe: vi.fn(),
    setComponents: vi.fn(),
    simulateSalePrice: vi.fn(),
    discard: vi.fn(),
    save: vi.fn(),
    saving: false,
    conflict: false,
    error: null,
    reload: vi.fn(),
    ...overrides,
  };
}

function renderPanel(supplyId: number, draft: CostDraft) {
  const view = draft.sheet!;
  const supply = view.snapshot.supplies.find((s) => s.id === supplyId)!;
  render(
    <ApiContext.Provider value={new FakeApiClient()}>
      <SupplyCostPanel
        supply={supply}
        view={view}
        draft={draft}
        localValue={undefined}
        error={undefined}
        selectedChoice={undefined}
        onPriceChange={vi.fn()}
        onPackageChange={vi.fn()}
        onClose={vi.fn()}
      />
    </ApiContext.Provider>,
  );
}

describe('usageNamesOf', () => {
  it('lista os lanches e as fichas de produção que levam o insumo', () => {
    const view = createDefaultCostSheet();
    expect(usageNamesOf(2, view)).toEqual(['X Salada']);
    expect(usageNamesOf(1, view)).toEqual([
      'Ficha: Hambúrguer artesanal carne',
    ]);
  });
});

describe('usageNamesOf: lanche repetido', () => {
  it('o mesmo lanche em duas categorias aparece uma vez só', () => {
    const view = createDefaultCostSheet();
    const [xSalada] = view.snapshot.products;
    view.snapshot.products.push({ ...xSalada, id: 11, categoryId: 2 });
    expect(usageNamesOf(2, view)).toEqual(['X Salada']);
  });
});

describe('SupplyCostPanel', () => {
  it('insumo comprado: editor de embalagem e preço, custo de 1 unidade e onde entra', () => {
    renderPanel(3, createMockDraft());
    expect(
      screen.getByRole('dialog', { name: 'Pão de hambúrguer' }),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText(/preço base do pão de hambúrguer/i),
    ).toBeInTheDocument();
    expect(screen.getByText('X Salada')).toBeInTheDocument();
  });

  // 2026-12-02: a mussarela entra em 33 lanches e a lista empurrava o histórico para baixo.
  it('mais de 12 lanches: mostra 12 e "mais N" abre o resto', async () => {
    const draft = createMockDraft();
    const products = draft.sheet!.snapshot.products;
    const withBread = products.find((p) =>
      p.components.some((c) => c.supplyId === 3),
    )!;
    for (let n = 1; n <= 14; n++)
      products.push({ ...withBread, id: 900 + n, name: `Lanche ${n}` });
    renderPanel(3, draft);

    const usage = screen.getByText('Lanche 1').closest('ul')!;
    expect(usage.querySelectorAll('li:not(.supply-panel-more)')).toHaveLength(
      12,
    );
    await userEvent.click(screen.getByRole('button', { name: 'mais 3' }));
    expect(screen.getByText('Lanche 14')).toBeVisible();
    expect(screen.queryByRole('button', { name: /^mais/ })).toBeNull();
  });

  it('insumo de ficha não tem editor de preço', () => {
    renderPanel(2, createMockDraft());
    expect(
      screen.getByText('o custo vem da ficha em Produção'),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(/preço base/i)).toBeNull();
  });

  it('com o preço no rascunho, avisa que falta salvar na barra de cima', () => {
    renderPanel(
      1,
      createMockDraft({
        changes: {
          ...createEmptyCostChanges(),
          basePrices: [
            {
              supplyId: 1,
              basePrice: '45.00',
              baseQuantity: '1',
              baseLabel: 'kg',
            },
          ],
        },
      }),
    );
    expect(
      screen.getByText(
        'A mudança fica no rascunho: confira e salve na barra de cima.',
      ),
    ).toBeInTheDocument();
  });
});
