import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { AnswerCard } from '../api/assistant-card-types';
import {
  PERIOD_OPTIONS,
  SALES_CARD,
} from '../test-support/fake-assistant-cards';
import { RefineChips } from './RefineChips';

const REMEMBER: AnswerCard['options'][number] = {
  id: 'remember',
  kind: 'remember_alias',
  label: 'Lembrar que leite ninho é Leite em Pó',
  alias: 'leite ninho',
  itemKind: 'PRODUCT',
  itemIds: [24],
};

function show(card: AnswerCard = SALES_CARD, busy = false) {
  const onOption = vi.fn(() => Promise.resolve(true));
  render(
    <RefineChips
      card={card}
      index={1}
      onOption={onOption}
      busy={busy}
      today="2026-12-16"
    />,
  );
  return { onOption, user: userEvent.setup() };
}

const periods = () => screen.getByRole('group', { name: 'Período' });

describe('RefineChips', () => {
  it('um botão por período, o do cartão apertado', () => {
    show();

    const buttons = within(periods()).getAllByRole('button');
    expect(buttons.map((button) => button.textContent)).toEqual([
      'Esta semana',
      'Últimas 4 semanas',
      'Dezembro',
      'Novembro',
      'Outro período…',
    ]);
    expect(
      within(periods()).getByRole('button', { name: 'Últimas 4 semanas' }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(
      within(periods()).getByRole('button', { name: 'Novembro' }),
    ).toHaveAttribute('aria-pressed', 'false');
  });

  it('clicar num período chama a opção com o índice do cartão', async () => {
    const { onOption, user } = show();

    await user.click(screen.getByRole('button', { name: 'Novembro' }));

    expect(onOption).toHaveBeenCalledWith(1, PERIOD_OPTIONS[3]);
  });

  it('enquanto uma resposta corre, todos desligados', () => {
    show(SALES_CARD, true);

    for (const button of within(periods()).getAllByRole('button'))
      expect(button).toBeDisabled();
  });

  it('"Outro período…" só abre o diálogo no clique; confirmar manda as datas', async () => {
    const { onOption, user } = show();
    expect(screen.queryByRole('dialog')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Outro período…' }));
    const dialog = screen.getByRole('dialog', { name: 'Outro período' });
    await user.click(
      within(dialog).getByRole('radio', { name: 'Personalizado' }),
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Ver este período' }),
    );

    expect(onOption).toHaveBeenCalledWith(1, PERIOD_OPTIONS[4], {
      de: expect.stringMatching(/^\d{4}-\d{2}-01$/),
      ate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('cartão sem botões de período não mostra a linha', () => {
    show({ ...SALES_CARD, options: [] });

    expect(screen.queryByRole('group', { name: 'Período' })).toBeNull();
  });

  it('"Lembrar que…" grava e vira "Lembrado"', async () => {
    const { onOption, user } = show({ ...SALES_CARD, options: [REMEMBER] });

    await user.click(screen.getByRole('button', { name: REMEMBER.label }));

    expect(onOption).toHaveBeenCalledWith(1, REMEMBER);
    expect(
      await screen.findByRole('button', { name: 'Lembrado: leite ninho' }),
    ).toBeDisabled();
  });
});
