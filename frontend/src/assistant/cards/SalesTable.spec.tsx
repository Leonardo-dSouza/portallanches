import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type {
  AnswerCard,
  ItemRef,
  ProductSalesRow,
} from '../../api/assistant-card-types';
import { SALES_CARD } from '../../test-support/fake-assistant-cards';
import { AnswerCardView } from './AnswerCardView';

type SalesCard = Extract<AnswerCard, { kind: 'product_sales' }>;

const sales = SALES_CARD as SalesCard;

function show(card: SalesCard, busy = false) {
  const onOption = vi.fn();
  render(
    <AnswerCardView
      card={card}
      index={2}
      onOption={onOption}
      busy={busy}
      today="2026-12-16"
    />,
  );
  return { onOption, user: userEvent.setup() };
}

const salesTable = () => screen.getByRole('table', { name: /Vendas de cocas/ });

function manyRows(count: number): ProductSalesRow[] {
  return Array.from({ length: count }, (_, index) => ({
    id: 100 + index,
    name: `Coca ${index + 1}`,
    category: 'Refrigerantes',
    active: true,
    quantity: count - index,
    revenue: '10.00',
  }));
}

describe('tabela de vendas por produto', () => {
  it('período no título, números à direita, total no rodapé e iFood à parte', () => {
    show(sales);

    const table = salesTable();
    expect(table.querySelector('caption')?.textContent).toBe(
      'Vendas de cocasúltimas 4 semanas · 19/11 a 16/12',
    );
    const lata = within(table).getByRole('row', { name: /Coca-Cola Lata/ });
    expect(within(lata).getByText('R$ 12,00')).toHaveClass('num');
    const total = within(table).getByRole('row', { name: /Total/ });
    expect(total.closest('tfoot')).not.toBeNull();
    expect(total.textContent).toBe('Total20R$ 282,00');
    expect(
      screen.getByText('iFood (à parte): 2 un · R$ 19,80 bruto'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Dentro de combos: Coca-Cola Lata 3 un (Combo 01)'),
    ).toBeInTheDocument();
  });

  it('produto desativado aparece com "fora do cardápio"', () => {
    const rows = [{ ...sales.rows[0], active: false }];
    show({ ...sales, rows });

    expect(
      within(salesTable()).getByText('Coca-Cola 2L (fora do cardápio)'),
    ).toBeInTheDocument();
  });

  it('14 linhas mostram 10 e "Ver todos (14)", que abre no lugar', async () => {
    const { user } = show({ ...sales, rows: manyRows(14) });

    expect(
      within(salesTable()).getAllByRole('row', { name: /^Coca \d+/ }),
    ).toHaveLength(10);
    await user.click(screen.getByRole('button', { name: 'Ver todos (14)' }));

    expect(
      within(salesTable()).getAllByRole('row', { name: /^Coca \d+/ }),
    ).toHaveLength(14);
    expect(screen.queryByRole('button', { name: /Ver todos/ })).toBeNull();
  });

  it('"Deixei de fora" com "Incluir" chama a opção do cartão', async () => {
    const { onOption, user } = show(sales);

    expect(screen.getByText(/Deixei de fora: Doce Cocada/)).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: 'Incluir Doce Cocada' }),
    );

    expect(onOption).toHaveBeenCalledWith(2, sales.options.at(-1));
  });

  it('nada achado: "Não achei; quis dizer…" com uma opção por sugestão, desligadas enquanto corre', () => {
    const leite: ItemRef = {
      id: 24,
      name: 'Leite em Pó',
      category: 'Mercearia',
      active: true,
    };
    const card: SalesCard = {
      ...sales,
      query: 'leite ninho',
      rows: [],
      total: { quantity: 0, revenue: '0.00' },
      ifood: null,
      inCombos: [],
      leftOut: [],
      suggestions: [leite],
      options: [
        {
          id: 'suggest-24',
          kind: 'include',
          label: 'Leite em Pó',
          productIds: [24],
        },
      ],
    };
    show(card, true);

    expect(screen.queryByRole('table')).toBeNull();
    expect(
      screen.getByText('Não achei "leite ninho"; quis dizer:'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Leite em Pó' })).toBeDisabled();
  });

  it('sem nada e sem sugestão: diz que não achou', () => {
    show({
      ...sales,
      query: 'nutella',
      rows: [],
      ifood: null,
      inCombos: [],
      leftOut: [],
      options: [],
    });

    expect(
      screen.getByText('Não achei "nutella" nas vendas.'),
    ).toBeInTheDocument();
  });

  it('parecidos fora da tabela viram uma nota', () => {
    show({ ...sales, similarCount: 42 });

    expect(
      screen.getByText('+42 parecidos fora da tabela'),
    ).toBeInTheDocument();
  });
});
