import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AnswerCard } from '../../api/assistant-card-types';
import {
  CALC_CARD,
  CONSUMPTION_CARD,
  MONTHLY_CARD,
  PAO_FORECAST,
  PRICES_CARD,
  SALES_CARD,
  STOCK_CARD,
} from '../../test-support/fake-assistant-cards';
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
    />,
  );
  return { onOption };
}

const table = (name: string) =>
  screen.getByRole('table', { name: new RegExp(name) });

describe('AnswerCardView', () => {
  it('kind desconhecido mostra o texto de reserva, sem quebrar', () => {
    const future = {
      kind: 'cash_flow',
      v: 1,
      options: [],
      source: null,
      period: {
        from: '2026-12-01',
        to: '2026-12-16',
        label: 'dezembro',
        clamped: false,
      },
      rows: [{ name: 'Entradas', total: '900.00' }],
    } as unknown as AnswerCard;

    const { container } = render(
      <AnswerCardView
        card={future}
        index={0}
        onOption={vi.fn()}
        busy={false}
        today="2026-12-16"
      />,
    );

    const fallback = container.querySelector('pre.card-fallback');
    expect(fallback?.textContent).toBe(
      'dezembro (01/12 a 16/12)\nEntradas — 900.00',
    );
  });

  it('versão nova de um kind conhecido também cai no texto', () => {
    const { container } = render(
      <AnswerCardView
        card={{ ...STOCK_CARD, v: 2 }}
        index={0}
        onOption={vi.fn()}
        busy={false}
        today="2026-12-16"
      />,
    );

    expect(container.querySelector('pre.card-fallback')?.textContent).toContain(
      'Pão de hambúrguer',
    );
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('série por mês: mês por extenso, total no rodapé e média dos meses fechados', () => {
    show(MONTHLY_CARD);

    const months = table('Vendas por mês');
    expect(
      within(months).getByRole('row', {
        name: /outubro de 2026 120 R\$ 4\.943,40/,
      }),
    ).toBeInTheDocument();
    const total = within(months).getAllByRole('rowgroup').at(-1);
    expect(total?.textContent).toContain('R$ 10.283,50');
    expect(
      screen.getByText(
        'Média dos meses fechados (outubro de 2026 e novembro de 2026): R$ 5.141,75 · 125 pedidos',
      ),
    ).toBeInTheDocument();
  });

  it('estoque: mínimo, validade, avisos e insumo sem controle', () => {
    show(STOCK_CARD);

    const stock = table('Estoque');
    const pao = within(stock).getByRole('row', { name: /Pão de hambúrguer/ });
    expect(pao.textContent).toContain('4 un (mín. 20)');
    expect(pao.textContent).toContain('18/12');
    expect(within(pao).getByText('vence logo')).toBeInTheDocument();
    expect(within(pao).getByText('abaixo do mínimo')).toBeInTheDocument();
    expect(
      within(stock).getByRole('row', {
        name: /Coca-Cola 2,5L sem controle de estoque/,
      }),
    ).toBeInTheDocument();
  });

  it('preços pagos: último, mais barato e média por unidade', () => {
    show(PRICES_CARD);

    const row = within(table('Preços pagos')).getByRole('row', {
      name: /Muçarela/,
    });
    expect(row.textContent).toContain('R$ 32,90/kg em 10/12');
    expect(row.textContent).toContain('R$ 29,90/kg em 25/11');
    expect(row.textContent).toContain('R$ 31,00/kg');
    expect(row.textContent).not.toContain('QUEIJO MUSS');
  });

  it('consumo: total e noites abertas', () => {
    show(CONSUMPTION_CARD);

    const row = within(table('Consumo')).getByRole('row', {
      name: /Pão de hambúrguer/,
    });
    expect(row.textContent).toContain('312,5 un');
    expect(row.textContent).toContain('24');
  });

  it('quanto pedir: um visor por insumo', () => {
    show({
      kind: 'forecast',
      v: 1,
      options: [],
      source: null,
      rows: [
        PAO_FORECAST,
        { ...PAO_FORECAST, supplyId: 12, supplyName: 'Pão brioche' },
      ],
    });

    expect(
      screen.getByRole('figure', { name: 'Pedir de Pão de hambúrguer' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('figure', { name: 'Pedir de Pão brioche' }),
    ).toBeInTheDocument();
  });

  it('cálculo mostra as parcelas com sinal, o resultado e a conta escrita', () => {
    show(CALC_CARD);

    const calc = screen.getByRole('figure', { name: 'Conta' });
    expect(
      within(calc).getByText('Gastos de novembro').closest('li')?.textContent,
    ).toBe('−Gastos de novembroR$ 3.100,00');
    expect(
      within(calc).getByText('R$ 7.183,50', { selector: '.calc-result' }),
    ).toBeInTheDocument();
    expect(
      within(calc).getByText(
        'R$ 4.943,40 + R$ 5.340,10 − R$ 3.100,00 = R$ 7.183,50',
      ),
    ).toBeInTheDocument();
  });

  it('vendas por produto vão para a tabela de vendas', () => {
    show(SALES_CARD);

    expect(table('Vendas de cocas')).toBeInTheDocument();
  });
});
