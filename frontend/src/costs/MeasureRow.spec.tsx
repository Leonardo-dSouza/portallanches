import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { BasePriceChoice } from './base-price-values';
import { MeasureRow } from './MeasureRow';

const EGG_SHORTCUTS: BasePriceChoice[] = [
  { label: 'bandeja', quantity: '30' },
  { label: 'bandeja de 20', quantity: '20' },
  { label: null, quantity: '1' },
];

function renderRow(
  countUnit: string,
  initial: BasePriceChoice,
  shortcuts: BasePriceChoice[] = [],
) {
  const onChoice = vi.fn();
  render(
    <MeasureRow
      legend="Na nota, 1 Un é"
      countUnit={countUnit}
      initial={initial}
      shortcuts={shortcuts}
      onChoice={onChoice}
    >
      <span>R$ 21,90</span>
    </MeasureRow>,
  );
  return { onChoice, user: userEvent.setup() };
}

describe('MeasureRow', () => {
  it('mostra quantidade e medida; menos de 1 kg aparece em gramas', () => {
    renderRow('kg', { label: null, quantity: '0.5' });
    expect(
      screen.getByRole('group', { name: 'Na nota, 1 Un é' }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Quantidade')).toHaveValue('500');
    expect(screen.getByLabelText('Medida')).toHaveValue('g');
    expect(screen.getByText('R$ 21,90')).toBeInTheDocument();
  });

  it('digitar a quantidade avisa a escolha na unidade do insumo, sem nome de embalagem', async () => {
    const { onChoice, user } = renderRow('kg', { label: null, quantity: '1' });
    await user.selectOptions(screen.getByLabelText('Medida'), 'kg');
    await user.clear(screen.getByLabelText('Quantidade'));
    await user.type(screen.getByLabelText('Quantidade'), '1,6');
    expect(onChoice).toHaveBeenLastCalledWith({ label: null, quantity: '1.6' });
  });

  it('trocar a medida para gramas converte o que foi digitado', async () => {
    const { onChoice, user } = renderRow('kg', {
      label: null,
      quantity: '500',
    });
    await user.selectOptions(screen.getByLabelText('Medida'), 'g');
    expect(onChoice).toHaveBeenLastCalledWith({ label: null, quantity: '0.5' });
  });

  it('as embalagens viram teclas; apertar uma preenche a quantidade', async () => {
    const { onChoice, user } = renderRow('un', EGG_SHORTCUTS[0], EGG_SHORTCUTS);
    expect(
      screen.getByRole('button', { name: 'bandeja de 30 un' }),
    ).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'bandeja de 20' }));
    expect(onChoice).toHaveBeenLastCalledWith({
      label: 'bandeja de 20',
      quantity: '20',
    });
    expect(screen.getByLabelText('Quantidade')).toHaveValue('20');
    expect(
      screen.getByRole('button', { name: 'bandeja de 20' }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  it('digitar o tamanho de uma embalagem marca a tecla dela', async () => {
    const { onChoice, user } = renderRow('un', EGG_SHORTCUTS[2], EGG_SHORTCUTS);
    await user.clear(screen.getByLabelText('Quantidade'));
    await user.type(screen.getByLabelText('Quantidade'), '20');
    expect(onChoice).toHaveBeenLastCalledWith({
      label: 'bandeja de 20',
      quantity: '20',
    });
  });

  it('insumo em unidade não tem o que escolher na medida', () => {
    renderRow('un', { label: null, quantity: '1' });
    expect(screen.queryByRole('combobox', { name: 'Medida' })).toBeNull();
    expect(screen.getByText('un')).toBeInTheDocument();
  });

  it('quantidade zero bloqueia e diz o que esperava', async () => {
    const { onChoice, user } = renderRow('kg', { label: null, quantity: '1' });
    await user.clear(screen.getByLabelText('Quantidade'));
    await user.type(screen.getByLabelText('Quantidade'), '0');
    expect(onChoice).toHaveBeenLastCalledWith(null);
    expect(screen.getByLabelText('Quantidade')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Quantidade inválida "0": esperado número maior que zero',
    );
  });
});
