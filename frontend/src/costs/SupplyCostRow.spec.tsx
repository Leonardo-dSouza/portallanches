import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { CostSheetView, CostSupply } from '../api/cost-types';
import { formatMoney } from '../api/money';
import type { SupplyLastPrice } from '../api/purchase-types';
import type { CostDraft } from './use-cost-draft';
import { createDefaultCostSheet } from '../test-support/fake-cost-routes';
import { SupplyCostRow } from './SupplyCostRow';
import { createEmptyCostChanges } from './cost-draft';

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

function renderRow(
  supply: CostSupply,
  view: CostSheetView,
  extra: { lastPrice?: SupplyLastPrice; draft?: CostDraft } = {},
) {
  const onSelectSupply = vi.fn();
  const result = render(
    <table>
      <tbody>
        <SupplyCostRow
          supply={supply}
          view={view}
          draft={extra.draft ?? createMockDraft()}
          lastPrice={extra.lastPrice}
          onSelectSupply={onSelectSupply}
        />
      </tbody>
    </table>,
  );
  return { ...result, onSelectSupply };
}

describe('SupplyCostRow', () => {
  it('insumo sem custo mostra "sem custo", mesmo estando na lista de incompletos da API', () => {
    const draft = createMockDraft();
    const supply = { ...draft.sheet!.snapshot.supplies[0], unitCost: null };
    const view = { ...draft.sheet!, incompleteSupplyIds: [supply.id] };
    renderRow(supply, view);
    expect(screen.getByText('sem custo')).toBeInTheDocument();
    expect(screen.queryByText('incompleto')).toBeNull();
  });

  it('produzido com ficha incompleta mostra o custo parcial e a etiqueta "incompleto"', () => {
    const sheet = createDefaultCostSheet();
    const supply = {
      ...sheet.snapshot.supplies[0],
      unitCost: '5.9114',
      countUnit: 'un',
    };
    renderRow(supply, { ...sheet, incompleteSupplyIds: [supply.id] });

    expect(screen.getByText('R$ 5,91')).toBeInTheDocument();
    expect(screen.getByText('incompleto')).toBeInTheDocument();
  });

  it('a linha é só leitura: sem campo de preço nem select de embalagem', () => {
    const draft = createMockDraft();
    renderRow(draft.sheet!.snapshot.supplies[0], draft.sheet!);
    expect(screen.getByText('Acém')).toBeInTheDocument();
    expect(screen.queryByLabelText(/preço base do acém/i)).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('clicar em qualquer ponto da linha chama onSelectSupply', async () => {
    const user = userEvent.setup();
    const draft = createMockDraft();
    const supply = draft.sheet!.snapshot.supplies[0];
    const { onSelectSupply } = renderRow(supply, draft.sheet!);
    await user.click(screen.getByText(/por kg/));
    expect(onSelectSupply).toHaveBeenCalledWith(supply);
    await user.click(screen.getByRole('button', { name: 'Acém' }));
    expect(onSelectSupply).toHaveBeenCalledTimes(2);
  });

  it('a linha é uma frase: compra por R$ = custo de 1 unidade, com a conta', () => {
    const draft = createMockDraft();
    const supply: CostSupply = {
      ...draft.sheet!.snapshot.supplies[0],
      name: 'Hambúrguer 56g',
      countUnit: 'un',
      unitCost: '1.2444',
      basePrice: '44.80',
      baseQuantity: '36',
      baseLabel: 'caixa',
      packages: [{ name: 'caixa', quantity: '36' }],
    };
    renderRow(supply, draft.sheet!);
    expect(screen.getByText('R$ 44,80')).toBeInTheDocument();
    expect(screen.getByText('R$ 1,24')).toBeInTheDocument();
    expect(screen.getByText('por un')).toBeInTheDocument();
    expect(screen.getByText('(44,80 ÷ 36)')).toBeInTheDocument();
    expect(screen.getByText(/^usado em/)).toBeInTheDocument();
  });

  it('preço mudado no rascunho aparece novo, com o antigo riscado e a etiqueta "alterado"', () => {
    const draft = createMockDraft({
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
    });
    const supply = draft.sheet!.snapshot.supplies[0];
    const { container } = renderRow(supply, draft.sheet!, { draft });
    expect(screen.getByText('R$ 45,00')).toBeInTheDocument();
    expect(screen.getByText('alterado')).toBeInTheDocument();
    expect(container.querySelector('s.cell-was')).toHaveTextContent(
      formatMoney(supply.basePrice!),
    );
  });

  it('última compra acima da base: valor, mercado, data e "acima da base" em vermelho', () => {
    const draft = createMockDraft();
    renderRow(draft.sheet!.snapshot.supplies[0], draft.sheet!, {
      lastPrice: {
        source: 'invoice',
        issuedAt: '2026-10-30T14:20:00.000Z',
        vendorName: 'Faroeste',
        paidPerUnit: '1.2719',
        grossPerUnit: null,
        diffPercent: '2.2',
        above: true,
      },
    });
    expect(screen.getByText(/1,2719 · Faroeste · 30\/10/)).toBeInTheDocument();
    expect(screen.getByText('2,2% acima da base')).toHaveClass('text-danger');
    expect(screen.queryByText('gasto')).toBeNull();
  });

  it('última compra de gasto, abaixo da base: etiqueta "gasto" e "abaixo da base" em verde; sem compra, traço', () => {
    const draft = createMockDraft();
    const supply = draft.sheet!.snapshot.supplies[0];
    const { unmount } = renderRow(supply, draft.sheet!, {
      lastPrice: {
        source: 'expense',
        issuedAt: '2026-12-02T22:55:00.000Z',
        vendorName: 'Pães e Cia',
        paidPerUnit: '1.2194',
        grossPerUnit: null,
        diffPercent: '-2.0',
        above: false,
      },
    });
    expect(screen.getByText('gasto')).toBeInTheDocument();
    expect(screen.getByText('2,0% abaixo da base')).toHaveClass('text-success');
    unmount();
    renderRow(supply, draft.sheet!);
    expect(screen.getByText('—')).toBeInTheDocument();
  });
});
