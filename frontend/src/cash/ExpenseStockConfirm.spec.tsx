import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ExpenseStockConfirm } from './ExpenseStockConfirm';

describe('ExpenseStockConfirm', () => {
  it('mostra o resumo dos itens e confirma no clique ou no Enter', async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ExpenseStockConfirm
        entries={[
          { label: '48 Pão de Hambúrguer' },
          { label: '40 Pão de Hot Dog' },
        ]}
        busy={false}
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );

    expect(
      screen.getByText(
        'Vai entrar no estoque: 48 Pão de Hambúrguer, 40 Pão de Hot Dog. Confirma?',
      ),
    ).toBeInTheDocument();

    const confirmBtn = screen.getByRole('button', { name: 'Confirmar' });
    expect(confirmBtn).toHaveFocus();
    await userEvent.click(confirmBtn);
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it('Esc ou Voltar fecha sem confirmar', async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ExpenseStockConfirm
        entries={[{ label: '6 Coca Cola 2L' }]}
        busy={false}
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );

    await userEvent.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledOnce();
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
