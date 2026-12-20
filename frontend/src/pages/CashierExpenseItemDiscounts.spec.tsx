import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FakeApiClient } from '../test-support/fake-api-client';
import {
  COUPON_DISCOUNTS,
  COUPON_ITEMS,
  COUPON_LINK,
  COUPON_PREVIEW,
} from '../test-support/invoice-fixture';
import {
  click,
  postedBodies,
  renderCashier,
  type,
} from '../test-support/render-cashier';

// O cupom de 19/12 (sintético): 8 itens, 254,68 a pagar, desconto 9,36 em 4 itens do papel.
async function openCouponItems(api = new FakeApiClient()) {
  api.invoicePreviews[COUPON_LINK] = COUPON_PREVIEW;
  await renderCashier(api);
  await userEvent.click(screen.getByRole('tab', { name: 'Gastos' }));
  await click('Importar nota fiscal');
  await type('Colar link ou chave', `${COUPON_LINK}{Enter}`);
  const card = await screen.findByRole('group', { name: 'Nota fiscal lida' });
  await userEvent.click(
    within(card).getByRole('button', { name: 'Ver itens' }),
  );
  const dialog = await screen.findByRole('dialog', { name: 'Exemplo' });
  return { api, dialog };
}

async function typeCouponDiscounts(dialog: HTMLElement) {
  for (const { position, discount } of COUPON_DISCOUNTS) {
    const item = COUPON_ITEMS.find((i) => i.position === position);
    await userEvent.type(
      within(dialog).getByLabelText(`Desconto de ${item?.description}`),
      discount.replace('.', ','),
    );
  }
}

const amount = () => screen.getByLabelText('Valor');

describe('Caixa → Gastos: desconto de cada item da nota (2026-12-19)', () => {
  it('gasto novo com os 4 descontos digitados manda os descontos dos itens', async () => {
    const { api, dialog } = await openCouponItems();
    await typeCouponDiscounts(dialog);
    await userEvent.click(
      within(dialog).getAllByRole('button', { name: 'Fechar' })[0],
    );
    await type('Fornecedor ou conta', 'mercado');
    await click('Adicionar gasto');

    expect(postedBodies(api, '/expenses')).toEqual([
      expect.objectContaining({
        amount: '254.68',
        invoiceCode: COUPON_LINK,
        outsidePositions: [],
        itemDiscounts: COUPON_DISCOUNTS,
      }),
    ]);
  });

  it('granola de fora com os 4 descontos: o Valor sugerido é 228,78', async () => {
    const { dialog } = await openCouponItems();
    await userEvent.click(
      within(dialog).getByRole('checkbox', {
        name: 'Fora da lanchonete: GRANOLA TRADICIONAL 1KG',
      }),
    );
    await typeCouponDiscounts(dialog);

    expect(amount()).toHaveValue('228,78');
  });
});
