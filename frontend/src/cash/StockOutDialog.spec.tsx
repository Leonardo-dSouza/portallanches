import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { StockApi } from '../api/stock-api';
import type { StockOutItem } from '../api/types';
import { StockOutDialog } from './StockOutDialog';

const ITEMS: StockOutItem[] = [
  {
    supplyId: 176,
    supplyName: 'Coca-Cola Zero 600ml',
    available: '0',
    needed: '1',
  },
];

function fakeStock(): StockApi & { counts: unknown[] } {
  const counts: unknown[] = [];
  return {
    counts,
    listStock: async () => [],
    saveCounts: async (items) => {
      counts.push(...items);
    },
    getMovements: async () => {
      throw new Error('unused');
    },
  };
}

describe('StockOutDialog', () => {
  it('lista os itens sem saldo e "Tirar do pedido" fecha sem gravar nada', async () => {
    const stock = fakeStock();
    const onCancel = vi.fn();
    const onRetried = vi.fn();
    render(
      <StockOutDialog
        items={ITEMS}
        stock={stock}
        onRetrySave={onRetried}
        onCancel={onCancel}
      />,
    );

    const dialog = screen.getByRole('dialog', {
      name: 'Sem estoque no sistema',
    });
    expect(
      within(dialog).getByText('Coca-Cola Zero 600ml — tem 0, o pedido pede 1'),
    ).toBeInTheDocument();

    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Tirar do pedido' }),
    );
    expect(stock.counts).toEqual([]);
    expect(onRetried).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('corrigir saldo manda POST /stock/counts e repete o salvar do pedido', async () => {
    const stock = fakeStock();
    const onRetrySave = vi.fn(async () => {});
    const onCancel = vi.fn();
    render(
      <StockOutDialog
        items={ITEMS}
        stock={stock}
        onRetrySave={onRetrySave}
        onCancel={onCancel}
      />,
    );

    await userEvent.click(
      screen.getByRole('button', { name: 'Corrigir saldo' }),
    );
    await userEvent.type(screen.getByLabelText('Quanto tem de verdade?'), '2');
    await userEvent.click(
      screen.getByRole('button', { name: 'Salvar saldo e tentar novamente' }),
    );

    expect(stock.counts).toEqual([
      { supplyId: 176, status: 'COUNTED', quantity: '2' },
    ]);
    expect(onRetrySave).toHaveBeenCalledOnce();
  });

  it('no modo "ao lançar" mostra "Salvar saldo e continuar" e Esc chama onCancel', async () => {
    const stock = fakeStock();
    const onContinue = vi.fn(async () => {});
    const onCancel = vi.fn();
    const { rerender } = render(
      <StockOutDialog
        items={ITEMS}
        stock={stock}
        mode="add"
        onRetrySave={onContinue}
        onCancel={onCancel}
      />,
    );

    await userEvent.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledOnce();

    rerender(
      <StockOutDialog
        items={ITEMS}
        stock={stock}
        mode="add"
        onRetrySave={onContinue}
        onCancel={onCancel}
      />,
    );
    await userEvent.click(
      screen.getByRole('button', { name: 'Corrigir saldo' }),
    );
    await userEvent.type(
      screen.getByLabelText('Quanto tem de verdade?'),
      '3{Enter}',
    );

    expect(stock.counts).toEqual([
      { supplyId: 176, status: 'COUNTED', quantity: '3' },
    ]);
    expect(onContinue).toHaveBeenCalledOnce();
  });
});
