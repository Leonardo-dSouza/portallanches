import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Expense, Supply } from '../api/types';
import { FakeApiClient } from '../test-support/fake-api-client';
import { INVOICE_LINK, INVOICE_PREVIEW } from '../test-support/invoice-fixture';
import {
  click,
  pickCashDate,
  postedBodies,
  renderCashier,
  type,
} from '../test-support/render-cashier';

function supplyFixture(
  id: number,
  name: string,
  deductOnSale: boolean,
  countUnit = 'un',
  packages: Supply['packages'] = [],
): Supply {
  return {
    id,
    name,
    countUnit,
    minStock: null,
    unitCost: null,
    deductOnSale,
    dailyCount: false,
    sectionId: null,
    saleProduct: null,
    active: true,
    packages,
  };
}

function setupSuppliesApi(role: 'CAIXA' | 'ADMIN' = 'CAIXA') {
  const api = new FakeApiClient();
  api.role = role;
  api.supplies = [
    supplyFixture(10, 'Pão de Hambúrguer', true),
    supplyFixture(11, 'Pão de Hot Dog', true),
    supplyFixture(12, 'Batata Palha', false, 'pct'),
    supplyFixture(13, 'Coca Cola 2L', true, 'un', [
      { name: 'fardo', quantity: '6' },
    ]),
  ];
  api.expenseTypes = [
    { id: 1, name: 'Gás', nameKey: 'gas', active: true },
    { id: 2, name: 'Pães e Cia', nameKey: 'paes e cia', active: true },
  ];
  return api;
}

/** Padeiro com estoque lançado: a linha da Batata Palha ficou sem valor (Preço a conferir). */
function padeiroExpense(): Expense {
  return {
    id: 20,
    expenseTypeId: 2,
    description: 'Padeiro',
    amount: '160.20',
    invoice: null,
    priceReview: true,
    items: [
      {
        id: 1,
        position: 1,
        supplyId: 10,
        supplyName: 'Pão de Hambúrguer',
        countUnit: 'un',
        typedAmount: '48',
        packageName: null,
        quantity: '48',
        amount: '69.60',
        expiresOn: null,
        enterStock: true,
      },
      {
        id: 2,
        position: 2,
        supplyId: 12,
        supplyName: 'Batata Palha',
        countUnit: 'pct',
        typedAmount: '3',
        packageName: null,
        quantity: '3',
        amount: null,
        expiresOn: null,
        enterStock: false,
      },
    ],
  };
}

describe('Caixa → Gastos: itens, estoque e confirmação', () => {
  it('padeiro (3 linhas, R$ 160,20): caixa manda items sem preço e confirma os 2 que entram', async () => {
    const api = setupSuppliesApi('CAIXA');
    await renderCashier(api);
    await userEvent.click(screen.getByRole('tab', { name: 'Gastos' }));

    await type('Fornecedor ou conta', 'Pães e Cia');
    await type('Valor', '160,20');

    await click('Adicionar item');
    await click('Adicionar item');
    await click('Adicionar item');

    const rows = screen.getAllByTestId('expense-item-row');
    expect(rows).toHaveLength(3);

    // Caixa nunca vê campo de valor por linha:
    expect(within(rows[0]).queryByLabelText(/Valor/)).toBeNull();

    await userEvent.type(
      within(rows[0]).getByLabelText('Insumo'),
      'Pão de Hambúrguer',
    );
    await userEvent.type(within(rows[0]).getByLabelText('Quantidade'), '48');
    expect(within(rows[0]).getByLabelText('Entra no estoque')).toBeChecked();

    await userEvent.type(
      within(rows[1]).getByLabelText('Insumo'),
      'Pão de Hot Dog',
    );
    await userEvent.type(within(rows[1]).getByLabelText('Quantidade'), '40');
    expect(within(rows[1]).getByLabelText('Entra no estoque')).toBeChecked();

    await userEvent.type(
      within(rows[2]).getByLabelText('Insumo'),
      'Batata Palha',
    );
    await userEvent.type(within(rows[2]).getByLabelText('Quantidade'), '3');
    // Batata Palha não controla estoque: sem "Entra no estoque" nem "Vence":
    expect(within(rows[2]).queryByLabelText('Entra no estoque')).toBeNull();

    // Confirmação não abre sozinha antes de salvar:
    expect(screen.queryByRole('dialog')).toBeNull();

    await click('Adicionar gasto');
    const confirm = await screen.findByRole('dialog', {
      name: 'Vai entrar no estoque',
    });
    expect(
      within(confirm).getByText(
        'Vai entrar no estoque: 48 Pão de Hambúrguer, 40 Pão de Hot Dog. Confirma?',
      ),
    ).toBeInTheDocument();
    expect(postedBodies(api, '/expenses')).toEqual([]);

    await userEvent.click(
      within(confirm).getByRole('button', { name: 'Confirmar' }),
    );
    expect(postedBodies(api, '/expenses')).toEqual([
      {
        expenseTypeId: 2,
        amount: '160.20',
        items: [
          {
            supplyId: 10,
            typedAmount: '48',
            packageName: null,
            expiresOn: null,
            enterStock: true,
          },
          {
            supplyId: 11,
            typedAmount: '40',
            packageName: null,
            expiresOn: null,
            enterStock: true,
          },
          {
            supplyId: 12,
            typedAmount: '3',
            packageName: null,
            expiresOn: null,
            enterStock: false,
          },
        ],
      },
    ]);
  });

  // Regressão (2026-12-11, print do dono): o "em" mostrava "Selecione…" em vez da unidade do insumo,
  // porque o SelectField punha a própria opção vazia antes da opção "un" (as duas com valor '').
  it('"em" mostra a unidade do insumo e não oferece "Selecione…"', async () => {
    const api = setupSuppliesApi('CAIXA');
    await renderCashier(api);
    await userEvent.click(screen.getByRole('tab', { name: 'Gastos' }));
    await click('Adicionar item');

    const row = screen.getByTestId('expense-item-row');
    await userEvent.type(within(row).getByLabelText('Insumo'), 'Coca Cola 2L');
    const unitSelect = within(row).getByLabelText('em');

    expect(unitSelect).toHaveDisplayValue('un');
    expect(
      within(unitSelect).queryByRole('option', { name: 'Selecione…' }),
    ).toBeNull();

    await userEvent.selectOptions(unitSelect, 'fardo (6 un)');
    expect(unitSelect).toHaveDisplayValue('fardo (6 un)');
    await userEvent.selectOptions(unitSelect, 'un');
    expect(unitSelect).toHaveDisplayValue('un');
  });

  it('gasto de outro dia vem com "Entra no estoque" desmarcado e mostra a dica com a data', async () => {
    const api = setupSuppliesApi('ADMIN');
    await renderCashier(api);
    await pickCashDate('segunda, 21 de setembro de 2026');
    await screen.findByRole('heading', {
      name: 'Caixa de 21/09/2026 - Segunda',
    });
    await userEvent.click(screen.getByRole('tab', { name: 'Gastos' }));

    await type('Fornecedor ou conta', 'Pães e Cia');
    await type('Valor', '50,00');
    await click('Adicionar item');

    const row = screen.getByTestId('expense-item-row');
    await userEvent.type(
      within(row).getByLabelText('Insumo'),
      'Pão de Hambúrguer',
    );
    await userEvent.type(within(row).getByLabelText('Quantidade'), '20');

    expect(within(row).getByLabelText('Entra no estoque')).not.toBeChecked();
    expect(
      screen.getByText(
        'Gasto de 21/09: a mercadoria já está no estoque? Marque para somar agora.',
      ),
    ).toBeInTheDocument();

    await click('Adicionar gasto');
    // Nada marcado para entrar no estoque -> salva direto sem confirmação:
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(postedBodies(api, '/expenses?date=2026-09-21')).toHaveLength(1);
  });

  it('nota com candidato manda invoiceStock ao salvar após confirmar', async () => {
    const api = setupSuppliesApi('CAIXA');
    api.invoicePreviews[INVOICE_LINK] = {
      ...INVOICE_PREVIEW,
      stockCandidates: [
        {
          position: 2,
          supplyId: 13,
          supplyName: 'Coca Cola 2L',
          quantity: '6',
          countUnit: 'un',
        },
      ],
    };
    await renderCashier(api);
    await userEvent.click(screen.getByRole('tab', { name: 'Gastos' }));
    await click('Importar nota fiscal');
    await type('Colar link ou chave', `${INVOICE_LINK}{Enter}`);

    await screen.findByRole('group', { name: 'Nota fiscal lida' });
    expect(screen.getByText('Vai entrar no estoque')).toBeInTheDocument();
    expect(screen.getByLabelText('Coca Cola 2L (6 un)')).toBeChecked();

    await type('Fornecedor ou conta', 'Gás');
    await click('Adicionar gasto');
    const confirm = await screen.findByRole('dialog', {
      name: 'Vai entrar no estoque',
    });
    expect(
      within(confirm).getByText(
        'Vai entrar no estoque: 6 Coca Cola 2L. Confirma?',
      ),
    ).toBeInTheDocument();
    await userEvent.click(
      within(confirm).getByRole('button', { name: 'Confirmar' }),
    );

    expect(postedBodies(api, '/expenses')).toEqual([
      {
        expenseTypeId: 1,
        amount: '64.91',
        description: 'Exemplo',
        invoiceCode: INVOICE_LINK,
        outsidePositions: [],
        itemDiscounts: [],
        invoiceStock: [{ position: 2, expiresOn: null }],
      },
    ]);
  });

  // Nota do Assaí (2026-12-05): cada garrafa numa linha; a tela repetia "Coca-Cola 600ml (1 un)".
  const cocaLines = [
    { position: 2, quantity: '1' },
    { position: 3, quantity: '4' },
  ].map((line) => ({
    ...line,
    supplyId: 13,
    supplyName: 'Coca Cola 2L',
    countUnit: 'un',
  }));

  it('linhas da nota do mesmo insumo aparecem e confirmam como uma só', async () => {
    const api = setupSuppliesApi('CAIXA');
    api.invoicePreviews[INVOICE_LINK] = {
      ...INVOICE_PREVIEW,
      stockCandidates: cocaLines,
    };
    await renderCashier(api);
    await userEvent.click(screen.getByRole('tab', { name: 'Gastos' }));
    await click('Importar nota fiscal');
    await type('Colar link ou chave', `${INVOICE_LINK}{Enter}`);

    await screen.findByRole('group', { name: 'Nota fiscal lida' });
    expect(
      screen.getAllByRole('checkbox', { name: /Coca Cola 2L/ }),
    ).toHaveLength(1);
    expect(screen.getByLabelText('Coca Cola 2L (5 un)')).toBeChecked();

    await type('Fornecedor ou conta', 'Gás');
    await click('Adicionar gasto');
    const confirm = await screen.findByRole('dialog', {
      name: 'Vai entrar no estoque',
    });
    expect(
      within(confirm).getByText(
        'Vai entrar no estoque: 5 Coca Cola 2L. Confirma?',
      ),
    ).toBeInTheDocument();
    await userEvent.click(
      within(confirm).getByRole('button', { name: 'Confirmar' }),
    );

    expect(postedBodies(api, '/expenses')[0]).toMatchObject({
      invoiceStock: [
        { position: 2, expiresOn: null },
        { position: 3, expiresOn: null },
      ],
    });
  });

  // Review Focus 3 do plano de 2026-12-05: uma validade por insumo, mandada para todas as linhas.
  it('a validade do insumo agrupado vale para todas as linhas dele', async () => {
    const api = setupSuppliesApi('CAIXA');
    api.invoicePreviews[INVOICE_LINK] = {
      ...INVOICE_PREVIEW,
      stockCandidates: cocaLines,
    };
    await renderCashier(api);
    await userEvent.click(screen.getByRole('tab', { name: 'Gastos' }));
    await click('Importar nota fiscal');
    await type('Colar link ou chave', `${INVOICE_LINK}{Enter}`);

    await userEvent.click(
      await screen.findByRole('button', { name: /^Vence Coca Cola 2L/ }),
    );
    await userEvent.click(
      screen.getByRole('button', { name: /^[a-zçáéíóú-]+, 15 de / }),
    );
    await type('Fornecedor ou conta', 'Gás');
    await click('Adicionar gasto');
    await userEvent.click(
      within(
        await screen.findByRole('dialog', { name: 'Vai entrar no estoque' }),
      ).getByRole('button', { name: 'Confirmar' }),
    );

    const [first, second] = (
      postedBodies(api, '/expenses')[0] as {
        invoiceStock: { position: number; expiresOn: string | null }[];
      }
    ).invoiceStock;
    expect(first.expiresOn).toMatch(/-15$/);
    expect(second).toEqual({ position: 3, expiresOn: first.expiresOn });
  });

  it('desmarcar o insumo agrupado tira todas as linhas dele do estoque', async () => {
    const api = setupSuppliesApi('CAIXA');
    api.invoicePreviews[INVOICE_LINK] = {
      ...INVOICE_PREVIEW,
      stockCandidates: cocaLines,
    };
    await renderCashier(api);
    await userEvent.click(screen.getByRole('tab', { name: 'Gastos' }));
    await click('Importar nota fiscal');
    await type('Colar link ou chave', `${INVOICE_LINK}{Enter}`);

    await userEvent.click(await screen.findByLabelText('Coca Cola 2L (5 un)'));
    await type('Fornecedor ou conta', 'Gás');
    await click('Adicionar gasto');

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(postedBodies(api, '/expenses')[0]).not.toHaveProperty(
      'invoiceStock',
    );
  });

  it('admin vê "Preço a conferir" e edita o valor das linhas com estoque já lançado (itens só leitura)', async () => {
    const api = setupSuppliesApi('ADMIN');
    api.expenses = [padeiroExpense()];
    await renderCashier(api);
    await userEvent.click(screen.getByRole('tab', { name: 'Gastos' }));

    expect(screen.getByText('Preço a conferir')).toBeInTheDocument();
    await click('Editar');

    const rows = screen.getAllByTestId('expense-item-row');
    expect(rows).toHaveLength(2);
    // Itens só leitura porque já teve item com estoque lançado:
    expect(screen.queryByRole('button', { name: 'Adicionar item' })).toBeNull();
    expect(within(rows[0]).queryByLabelText('Insumo')).toBeNull();
    expect(within(rows[0]).getByText(/Pão de Hambúrguer/)).toBeInTheDocument();

    // Admin edita o valor da 2ª linha:
    const amountInput = within(rows[1]).getByLabelText('Valor do item');
    await userEvent.type(amountInput, '33,00');

    await click('Salvar alterações');
    // Já entrou no estoque antes -> não abre confirmação de novo:
    expect(screen.queryByRole('dialog')).toBeNull();

    const put = api.calls.find((c) => c.method === 'PUT');
    expect(put?.body).toMatchObject({
      items: [
        {
          supplyId: 10,
          typedAmount: '48',
          packageName: null,
          expiresOn: null,
          enterStock: true,
          amount: '69.60',
        },
        {
          supplyId: 12,
          typedAmount: '3',
          packageName: null,
          expiresOn: null,
          enterStock: false,
          amount: '33.00',
        },
      ],
    });
  });

  it('caixa na edição de gasto com estoque lançado não vê valor de linha nem "Preço a conferir"', async () => {
    const api = setupSuppliesApi('CAIXA');
    api.expenses = [
      {
        id: 20,
        expenseTypeId: 2,
        description: 'Padeiro',
        amount: '160.20',
        invoice: null,
        priceReview: true,
        items: [
          {
            id: 1,
            position: 1,
            supplyId: 10,
            supplyName: 'Pão de Hambúrguer',
            countUnit: 'un',
            typedAmount: '48',
            packageName: null,
            quantity: '48',
            amount: '69.60',
            expiresOn: null,
            enterStock: true,
          },
        ],
      },
    ];
    await renderCashier(api);
    await userEvent.click(screen.getByRole('tab', { name: 'Gastos' }));

    expect(screen.queryByText('Preço a conferir')).toBeNull();
    await click('Editar');
    expect(screen.queryByLabelText('Valor do item')).toBeNull();
  });

  it('"+ outra validade" copia o insumo para lançar duas validades do mesmo item', async () => {
    const api = setupSuppliesApi('CAIXA');
    await renderCashier(api);
    await userEvent.click(screen.getByRole('tab', { name: 'Gastos' }));

    await type('Fornecedor ou conta', 'Pães e Cia');
    await type('Valor', '100,00');
    await click('Adicionar item');

    const firstRow = screen.getByTestId('expense-item-row');
    await userEvent.type(
      within(firstRow).getByLabelText('Insumo'),
      'Pão de Hambúrguer',
    );
    await userEvent.type(within(firstRow).getByLabelText('Quantidade'), '24');
    await userEvent.click(
      within(firstRow).getByRole('button', { name: '+ outra validade' }),
    );

    const rows = screen.getAllByTestId('expense-item-row');
    expect(rows).toHaveLength(2);
    expect(within(rows[1]).getByLabelText('Insumo')).toHaveValue(
      'Pão de Hambúrguer',
    );
    expect(within(rows[1]).getByLabelText('Entra no estoque')).toBeChecked();
  });

  it('link do "Preço a conferir" abre o gasto em edição e diz o que falta', async () => {
    const api = setupSuppliesApi('ADMIN');
    api.expenses = [padeiroExpense()];
    await renderCashier(
      api,
      undefined,
      undefined,
      '/caixa?data=2026-09-22&gasto=20',
    );

    expect(
      await screen.findByRole('heading', { name: 'Editar gasto #20' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Falta o valor de 1 item/)).toBeInTheDocument();

    const [, batata] = screen.getAllByLabelText('Valor do item');
    await userEvent.type(batata, '90,60');
    expect(screen.queryByText(/Falta o valor de 1 item/)).toBeNull();
    expect(screen.queryByText(/não bate com o gasto/)).toBeNull();
  });
});
