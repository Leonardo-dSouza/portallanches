import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ApiContext } from '../api/api-context';
import type { SupplyPriceRecord } from '../api/purchase-types';
import { FakeApiClient } from '../test-support/fake-api-client';
import {
  SupplyPriceHistory,
  SupplyPriceHistoryDialog,
} from './SupplyPriceHistory';

const SAMPLE_PRICES: SupplyPriceRecord[] = [
  {
    source: 'invoice',
    invoiceId: 101,
    issuedAt: '2026-10-30T14:20:00.000Z',
    vendorName: 'Faroeste',
    productName: 'Hambúrguer Artesanal 56g',
    description: 'HB ARTESANAL 56G CX 36',
    quantity: '2',
    unit: 'CX',
    unitPrice: '45.79',
    label: 'caixa',
    baseQuantity: '36',
    paidPerUnit: '1.2719',
    grossPerUnit: null,
    basePerUnit: '1.2444',
    diffPercent: '2.2',
    above: true,
  },
  {
    source: 'expense',
    invoiceId: null,
    issuedAt: '2026-10-15T10:00:00.000Z',
    vendorName: 'Pães e Cia',
    productName: 'Pão de Hambúrguer',
    description: 'Pão de Hambúrguer',
    quantity: '48',
    unit: 'un',
    unitPrice: '69.60',
    label: null,
    baseQuantity: '1',
    paidPerUnit: '1.45',
    grossPerUnit: null,
    basePerUnit: '1.45',
    diffPercent: '0.0',
    above: false,
  },
];

describe('SupplyPriceHistory', () => {
  it('mostra mensagem quando não há nenhuma compra ligada ao insumo', async () => {
    const api = new FakeApiClient();
    api.purchases.supplyPrices[10] = [];

    render(
      <ApiContext.Provider value={api}>
        <SupplyPriceHistory supplyId={10} />
      </ApiContext.Provider>,
    );

    expect(
      await screen.findByText(
        'Nenhuma compra ligada a este insumo ainda. Ligue os itens das notas em Compras → Notas.',
      ),
    ).toBeInTheDocument();
  });

  it('lista as compras com coluna Origem ("Nota" ou "Gasto"), data, mercado, produto, valores e diferença %', async () => {
    const api = new FakeApiClient();
    api.purchases.supplyPrices[10] = SAMPLE_PRICES;

    render(
      <ApiContext.Provider value={api}>
        <SupplyPriceHistory supplyId={10} />
      </ApiContext.Provider>,
    );

    expect(
      await screen.findByRole('columnheader', { name: 'Origem' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Nota')).toBeInTheDocument();
    expect(screen.getByText('Gasto')).toBeInTheDocument();
    expect(screen.getByText('Faroeste')).toBeInTheDocument();
    expect(screen.getByText('Pães e Cia')).toBeInTheDocument();
    expect(screen.getByText('HB ARTESANAL 56G CX 36')).toBeInTheDocument();
    expect(screen.getByText('2 CX')).toBeInTheDocument();
    expect(screen.getByText('45,79')).toBeInTheDocument();
    expect(screen.getByText('1,2719')).toBeInTheDocument();

    const diffAbove = screen.getByText('+2,2%');
    expect(diffAbove).toHaveClass('text-danger');
  });

  it('linhas iguais da mesma nota aparecem uma vez com a quantidade somada', async () => {
    const api = new FakeApiClient();
    api.purchases.supplyPrices[10] = [SAMPLE_PRICES[0], SAMPLE_PRICES[0]];

    render(
      <ApiContext.Provider value={api}>
        <SupplyPriceHistory supplyId={10} />
      </ApiContext.Provider>,
    );

    expect(await screen.findByText('4 CX')).toBeInTheDocument();
    expect(screen.getAllByText('HB ARTESANAL 56G CX 36')).toHaveLength(1);
  });

  it('SupplyPriceHistoryDialog exibe o histórico dentro de um diálogo modal', async () => {
    const api = new FakeApiClient();
    api.purchases.supplyPrices[10] = SAMPLE_PRICES;

    render(
      <ApiContext.Provider value={api}>
        <SupplyPriceHistoryDialog
          supply={{ id: 10, name: 'Hambúrguer 56g' }}
          onClose={() => {}}
        />
      </ApiContext.Provider>,
    );

    const dialog = await screen.findByRole('dialog', {
      name: 'Histórico: Hambúrguer 56g',
    });
    expect(within(dialog).getByText('Faroeste')).toBeInTheDocument();
  });

  it('compra com desconto do item: o pago por unidade com o cheio riscado (2026-12-19)', async () => {
    const api = new FakeApiClient();
    api.purchases.supplyPrices[10] = [
      { ...SAMPLE_PRICES[0], paidPerUnit: '1.2', grossPerUnit: '1.2719' },
      {
        ...SAMPLE_PRICES[0],
        invoiceId: 102,
        issuedAt: '2026-10-01T14:20:00.000Z',
      },
    ];
    render(
      <ApiContext.Provider value={api}>
        <SupplyPriceHistory supplyId={10} />
      </ApiContext.Provider>,
    );

    const rows = (await screen.findAllByText('Faroeste')).map((cell) =>
      cell.closest('tr')!,
    );
    expect(rows[0].querySelector('s')?.textContent).toBe('1,2719');
    expect(
      within(rows[0]).getByLabelText('R$ 1,20, sem desconto R$ 1,2719'),
    ).toBeInTheDocument();
    expect(rows[1].querySelector('s')).toBeNull();
  });
});
