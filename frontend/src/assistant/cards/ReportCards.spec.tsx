import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { AnswerCard } from '../../api/assistant-card-types';
import { PRICES_CARD } from '../../test-support/fake-assistant-cards';
import {
  CATEGORY_CARD,
  COSTS_CARD,
  DAILY_CARD,
  EXPENSES_CARD,
  NEIGHBORHOOD_CARD,
  NOT_FOUND_CARD,
  PERIOD_REPORT_CARDS,
  PURCHASES_CARD,
  RANKING_CARD,
  SUMMARY_CARD,
  WEEKDAY_CARD,
} from '../../test-support/fake-report-cards';
import { AnswerCardView } from './AnswerCardView';

function show(card: AnswerCard) {
  const onOption = vi.fn();
  render(
    <AnswerCardView
      card={card}
      index={0}
      onOption={onOption}
      busy={false}
      today="2026-12-16"
      onPin={vi.fn()}
    />,
  );
  return { onOption };
}

/** Texto das células de cada linha da tabela, com o cabeçalho e o rodapé. */
function rowsOf(name: RegExp): string[] {
  const rows = within(screen.getByRole('table', { name })).getAllByRole('row');
  return rows.map((row) =>
    [...row.children].map((cell) => cell.textContent).join(' | '),
  );
}

describe('cartões da Análise, dos Custos e das Compras', () => {
  it('bairros: entregas e vendido, com o total de entregas embaixo', () => {
    show(NEIGHBORHOOD_CARD);

    expect(rowsOf(/Entregas por bairro/)).toContain('Centro | 7 | R$ 350,00');
    expect(screen.getByText('Entregas no período: 10')).toBeInTheDocument();
  });

  it('dia a dia: data com o dia da semana e total', () => {
    show(DAILY_CARD);

    expect(rowsOf(/Vendas por dia/)).toEqual([
      'Noite | Pedidos | Vendido',
      '15/12 Terça | 40 | R$ 1.200,00',
      'Total | 40 | R$ 1.200,00',
    ]);
  });

  it('mais vendidos, categorias e dias da semana', () => {
    show(RANKING_CARD);
    show(CATEGORY_CARD);
    show(WEEKDAY_CARD);

    expect(rowsOf(/Mais vendidos/)[1]).toBe('X Bacon | 120 | R$ 3.600,00');
    expect(rowsOf(/Vendas por categoria/)[1]).toBe(
      'Lanches | 300 | R$ 9.000,00',
    );
    expect(rowsOf(/Vendas por dia da semana/)[1]).toBe(
      'Sábado | 4 | 50,3 | R$ 1.500,00',
    );
  });

  it('resumo: agora, antes e a variação; iFood à parte', () => {
    show(SUMMARY_CARD);

    expect(rowsOf(/Resumo das vendas/)).toEqual([
      ' | Agora | Antes | Variação',
      'Faturamento | R$ 3.000,00 | R$ 2.500,00 | +20,0%',
      'Pedidos | 100 | 125 | -20,0%',
      'Ticket médio | R$ 30,00 | R$ 30,00 | 0,0%',
      'Entregas | 10 | 0 | —',
    ]);
    expect(screen.getByText('Antes: 22/10 a 18/11.')).toBeInTheDocument();
    expect(screen.getByText(/iFood \(à parte\): 12 pedidos/)).toHaveTextContent(
      'R$ 480,00 bruto · R$ 384,00 líquido',
    );
  });

  it('gastos: tipos, total e motoboy fora da soma', () => {
    show(EXPENSES_CARD);

    expect(rowsOf(/Gastos por tipo/)).toEqual([
      'Tipo | Lançamentos | Total',
      'Assaí | 3 | R$ 1.000,00',
      'Gás | 2 | R$ 250,00',
      'Total | 5 | R$ 1.250,00',
    ]);
    expect(screen.getByText(/Motoboys \(à parte\)/)).toHaveTextContent(
      'R$ 500,00',
    );
  });

  it('custos: abaixo da meta marcado, custo incompleto e sem preço', () => {
    show(COSTS_CARD);

    expect(rowsOf(/Custos dos lanches/)).toEqual([
      'Lanche | Preço | Custo | Margem',
      'X Saladaabaixo da meta | R$ 22,00 | R$ 11,00 | 50,0%',
      'X Novocusto incompleto | — | R$ 11,00 | —',
    ]);
    expect(screen.getByText('+2 parecidos fora da tabela')).toBeInTheDocument();
  });

  it('últimas compras: data, mercado, quantidade, preço por kg e o menor preço com o lugar', () => {
    show(PURCHASES_CARD);

    expect(rowsOf(/Compras de Muçarela/)).toEqual([
      'Compra | Mercado | Quantidade | Preço',
      '10/12 | Assaí | 4,2 kg | R$ 34,64/kg',
      '10/12 | Assaí | 0,5 kg | R$ 39,90/kg',
      '05/12 | Spani | 5 kg | R$ 31,70/kg',
    ]);
    expect(
      screen.getByText('Menor preço pago: R$ 29,90/kg em 01/12 — Feira'),
    ).toBeInTheDocument();
  });

  it('preços: o menor pago toma o lugar do mais barato quando o cartão tem (os da Etapa 1.5 não têm)', () => {
    if (PRICES_CARD.kind !== 'supply_prices') throw new Error('cartão errado');
    const [row] = PRICES_CARD.rows;
    show(PRICES_CARD);
    expect(rowsOf(/Preços pagos/)[0]).not.toContain('Menor pago');
    cleanup();

    show({
      ...PRICES_CARD,
      rows: [{ ...row, lowest: PURCHASES_CARD.rows[0].lowest }],
    });
    expect(rowsOf(/Preços pagos/)[0]).toBe(
      'Insumo | Último | Menor pago | Média',
    );
    expect(rowsOf(/Preços pagos/)[1]).toContain('R$ 29,90/kg01/12 · Feira');
  });

  it('cartão da Etapa 1.5 com a hora da nota gravada mostra só o dia', () => {
    if (PRICES_CARD.kind !== 'supply_prices') throw new Error('cartão errado');
    const [row] = PRICES_CARD.rows;
    const last = { ...row.last, issuedAt: '2026-12-10T15:00:00.000Z' };

    show({ ...PRICES_CARD, rows: [{ ...row, last }] });

    expect(rowsOf(/Preços pagos/)[1]).toContain('R$ 32,90/kg em 10/12');
  });

  it.each(PERIOD_REPORT_CARDS)(
    '$kind sem linhas diz que não houve nada e mantém os períodos',
    (card) => {
      show({ ...card, rows: [] } as AnswerCard);

      expect(screen.queryByRole('table')).toBeNull();
      expect(screen.getByText(/^Nenhum/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Novembro' })).toBeEnabled();
    },
  );

  it('insumo não achado: a sugestão é um botão que refaz a consulta', async () => {
    const { onOption } = show(NOT_FOUND_CARD);

    expect(
      screen.getByText('Não achei "leite ninho"; quis dizer:'),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Leite em Pó' }));

    expect(onOption).toHaveBeenCalledWith(0, NOT_FOUND_CARD.options[0]);
    expect(screen.queryByRole('button', { name: /Fixar/ })).toBeNull();
  });

  it.each([...PERIOD_REPORT_CARDS, SUMMARY_CARD, COSTS_CARD, PURCHASES_CARD])(
    '$kind pode ser fixado',
    (card) => {
      show(card);

      expect(screen.getByRole('button', { name: /Fixar/ })).toBeEnabled();
    },
  );
});
