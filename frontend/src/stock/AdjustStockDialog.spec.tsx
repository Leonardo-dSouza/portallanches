import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { StockApi } from '../api/stock-api';
import { ApiError } from '../api/api-client';
import { stockItem } from '../test-support/render-stock-page';
import { AdjustStockDialog } from './AdjustStockDialog';

function fakeStock(error?: Error): StockApi & { saved: unknown[] } {
  const saved: unknown[] = [];
  return {
    saved,
    listStock: async () => [],
    saveCounts: async (items) => {
      if (error) throw error;
      saved.push(...items);
    },
    getMovements: async () => {
      throw new Error('unused');
    },
  };
}

describe('AdjustStockDialog', () => {
  it('pede "Quanto tem de verdade?", mostra "No sistema 40 → 36 (−4)" e manda COUNTED', async () => {
    const stock = fakeStock();
    const onSaved = vi.fn();
    const onClose = vi.fn();
    render(
      <AdjustStockDialog
        item={stockItem(10, 'Pão de Hambúrguer', { quantity: '40' })}
        stock={stock}
        onSaved={onSaved}
        onClose={onClose}
      />,
    );

    const input = screen.getByLabelText('Quanto tem de verdade?');
    await userEvent.type(input, '36');
    expect(screen.getByText('No sistema 40 → 36 (−4)')).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole('button', { name: 'Confirmar ajuste' }),
    );
    expect(stock.saved).toEqual([
      { supplyId: 10, status: 'COUNTED', quantity: '36' },
    ]);
    expect(onSaved).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('mostra erro da API se falhar ao salvar', async () => {
    const stock = fakeStock(new ApiError(500, 'Erro no servidor'));
    render(
      <AdjustStockDialog
        item={stockItem(10, 'Pão de Hambúrguer', { quantity: '40' })}
        stock={stock}
        onSaved={() => {}}
        onClose={() => {}}
      />,
    );
    await userEvent.type(screen.getByLabelText('Quanto tem de verdade?'), '36');
    await userEvent.click(
      screen.getByRole('button', { name: 'Confirmar ajuste' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Erro no servidor',
    );
  });
});
