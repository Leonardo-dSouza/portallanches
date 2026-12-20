import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ApiContext } from '../api/api-context';
import { FakeApiClient } from '../test-support/fake-api-client';
import { BACON_BOARD } from '../test-support/price-board-fixture';
import { SupplyPriceBoard } from './SupplyPriceBoard';

const RANGE = { from: '2025-11-19', to: '2026-11-18' };

function renderBoard(api = new FakeApiClient()) {
  render(
    <ApiContext.Provider value={api}>
      <SupplyPriceBoard range={RANGE} />
    </ApiContext.Provider>,
  );
  return api;
}

function apiWithBacon() {
  const api = new FakeApiClient();
  api.purchases.priceBoard = [BACON_BOARD];
  api.purchases.supplyPrices[10] = [
    {
      source: 'invoice',
      invoiceId: 11,
      issuedAt: '2026-11-11T12:00:00.000Z',
      vendorName: 'Assaí',
      productName: 'Bacon Seara kg',
      description: 'BACON SEARA PD kg',
      quantity: '2',
      unit: 'Kg',
      unitPrice: '36.90',
      label: null,
      baseQuantity: '1',
      paidPerUnit: '36.9',
      grossPerUnit: null,
      basePerUnit: null,
      diffPercent: null,
      above: false,
    },
    {
      source: 'invoice',
      invoiceId: 8,
      issuedAt: '2026-11-05T12:00:00.000Z',
      vendorName: 'Frios & Cia',
      productName: 'Bacon Aurora manta kg',
      description: 'BACON MANTA AURORA KG',
      quantity: '1',
      unit: 'KG',
      unitPrice: '41.90',
      label: null,
      baseQuantity: '1',
      paidPerUnit: '41.9',
      grossPerUnit: null,
      basePerUnit: null,
      diffPercent: null,
      above: false,
    },
  ];
  return api;
}

const baconRow = () => screen.findByRole('button', { name: /^Bacon/ });

describe('SupplyPriceBoard', () => {
  it('cada insumo diz quanto pagou por último, onde foi mais barato e quanto gastou', async () => {
    renderBoard(apiWithBacon());

    const row = await baconRow();
    // Pagou por último e mais barato no mesmo preço (Seara no Assaí).
    expect(within(row).getAllByText('R$ 36,90/kg')).toHaveLength(2);
    expect(within(row).getByText('Assaí, 11/11/2026')).toBeVisible();
    expect(
      within(row).getByText('Bacon Seara kg no Assaí, 11/11/2026'),
    ).toBeVisible();
    expect(within(row).getByText('R$ 230,70')).toBeVisible();
    expect(within(row).getByText('4 compras')).toBeVisible();
  });

  // 2026-12-02: o dono esperava a compra mais recente primeiro, não a mais barata.
  it('abrir o insumo mostra o último preço de cada marca em cada mercado, o mais recente primeiro', async () => {
    renderBoard(apiWithBacon());

    await userEvent.click(await baconRow());

    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1);
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringMatching(
        /^11\/11\/2026Bacon Seara kgAssaíR\$ 36,90\/kg2 comprasmais barato$/,
      ),
      expect.stringMatching(
        /^05\/11\/2026Bacon Aurora manta kgFrios & CiaR\$ 41,90\/kg1 compra$/,
      ),
      expect.stringMatching(
        /^28\/10\/2026Bacon Seara kgSpaniR\$ 38,50\/kg1 compra$/,
      ),
    ]);
  });

  it('preço de mais de 90 dias antes da última compra fica marcado como antigo', async () => {
    const api = apiWithBacon();
    api.purchases.priceBoard = [
      {
        ...BACON_BOARD,
        offers: [
          ...BACON_BOARD.offers,
          {
            productName: 'Bacon Rezende kg',
            vendorName: 'Assaí',
            paidPerUnit: '26.9',
            grossPerUnit: null,
            issuedAt: '2026-07-29T12:00:00.000Z',
            purchaseCount: 1,
            cheapest: false,
          },
        ],
      },
    ];
    renderBoard(api);

    await userEvent.click(await baconRow());

    const rezende = screen.getByText('Bacon Rezende kg').closest('tr')!;
    expect(rezende).toHaveAttribute('data-stale', 'true');
    expect(within(rezende).getByText('preço antigo')).toBeVisible();
    const spani = screen.getByText('Spani').closest('tr')!;
    expect(spani).toHaveAttribute('data-stale', 'false');
  });

  it('a ordem "Comprado por último" põe o insumo comprado mais recentemente primeiro', async () => {
    const user = userEvent.setup();
    const api = apiWithBacon();
    api.purchases.priceBoard = [
      {
        ...BACON_BOARD,
        supplyId: 3,
        supplyName: 'Acém',
        last: { ...BACON_BOARD.last, issuedAt: '2026-10-01T12:00:00.000Z' },
      },
      BACON_BOARD,
    ];
    renderBoard(api);

    const names = () =>
      screen
        .getAllByRole('button', { expanded: false })
        .map((b) => b.querySelector('.board-name')?.textContent)
        .filter(Boolean);
    expect(await screen.findByText('Acém')).toBeVisible();
    expect(names()).toEqual(['Acém', 'Bacon']);
    await user.click(
      screen.getByRole('button', { name: 'Comprado por último' }),
    );
    expect(names()).toEqual(['Bacon', 'Acém']);
  });

  it('o histórico mostra o produto de cada compra e filtra por produto', async () => {
    const user = userEvent.setup();
    renderBoard(apiWithBacon());

    await user.click(await baconRow());
    await user.click(
      screen.getByRole('button', { name: 'Ver o histórico do Bacon' }),
    );

    const dialog = await screen.findByRole('dialog', {
      name: 'Histórico: Bacon',
    });
    expect(
      within(dialog).getByRole('columnheader', { name: 'Produto' }),
    ).toBeVisible();
    expect(within(dialog).getByText('BACON MANTA AURORA KG')).toBeVisible();
    await user.click(
      within(dialog).getByRole('button', { name: 'Bacon Seara kg' }),
    );
    expect(within(dialog).queryByText('BACON MANTA AURORA KG')).toBeNull();
    expect(within(dialog).getByText('BACON SEARA PD kg')).toBeVisible();
  });

  it('o filtro do histórico junta a mesma marca escrita diferente (como o quadro)', async () => {
    const user = userEvent.setup();
    const api = apiWithBacon();
    const [seara, aurora] = api.purchases.supplyPrices[10];
    api.purchases.supplyPrices[10] = [
      seara,
      aurora,
      {
        ...seara,
        invoiceId: 3,
        issuedAt: '2026-10-28T12:00:00.000Z',
        productName: 'bacon seara KG',
        description: 'BACON SEARA SPANI kg',
      },
    ];
    renderBoard(api);
    await user.click(await baconRow());
    await user.click(
      screen.getByRole('button', { name: 'Ver o histórico do Bacon' }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: 'Histórico: Bacon',
    });

    expect(
      within(dialog).queryByRole('button', { name: 'bacon seara KG' }),
    ).toBeNull();
    await user.click(
      within(dialog).getByRole('button', { name: 'Bacon Seara kg' }),
    );
    expect(within(dialog).getByText('BACON SEARA PD kg')).toBeVisible();
    expect(within(dialog).getByText('BACON SEARA SPANI kg')).toBeVisible();
    expect(within(dialog).queryByText('BACON MANTA AURORA KG')).toBeNull();
  });

  it('a busca do insumo acha sem acento', async () => {
    const user = userEvent.setup();
    const api = new FakeApiClient();
    api.purchases.priceBoard = [
      BACON_BOARD,
      { ...BACON_BOARD, supplyId: 24, supplyName: 'Hambúrguer 56g' },
    ];
    renderBoard(api);
    await baconRow();

    await user.type(screen.getByLabelText('Buscar insumo'), 'hamburguer');

    expect(
      screen.getByRole('button', { name: /^Hambúrguer 56g/ }),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Bacon/ })).toBeNull();
  });

  it('sem compra ligada no período, diz como ligar', async () => {
    renderBoard();
    expect(
      await screen.findByText('Nenhum insumo com compra ligada'),
    ).toBeVisible();
  });

  it('último preço com desconto do item: o cheio riscado e o pago ao lado (2026-12-19)', async () => {
    const api = apiWithBacon();
    api.purchases.priceBoard = [
      {
        ...BACON_BOARD,
        last: {
          ...BACON_BOARD.last,
          paidPerUnit: '35.5',
          grossPerUnit: '36.9',
        },
      },
    ];
    renderBoard(api);

    const row = await baconRow();
    expect(row.querySelectorAll('s')).toHaveLength(1);
    expect(row.querySelector('s')?.textContent).toBe('R$ 36,90');
    expect(
      within(row).getByLabelText('R$ 35,50, sem desconto R$ 36,90'),
    ).toBeInTheDocument();
  });
});
