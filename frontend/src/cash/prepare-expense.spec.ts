import { describe, expect, it } from 'vitest';
import type { Expense } from '../api/types';
import { supply } from '../test-support/render-stock-page';
import type { ExpenseItemDraft } from './expense-form-values';
import {
  prepareExpense,
  type ExpenseFormSnapshot,
  type ExpenseInvoicePart,
} from './prepare-expense';

const GAS = { id: 1, name: 'Gás', nameKey: 'gas', active: true };

const draft = (overrides: Partial<ExpenseItemDraft>): ExpenseItemDraft => ({
  supplyId: 5,
  supplyQuery: 'Pão',
  typedAmount: '10',
  packageName: '',
  expiresOn: '',
  enterStock: true,
  amount: '',
  lockedStock: false,
  ...overrides,
});

const SAVED_WITH_ITEMS: Expense = {
  id: 9,
  expenseTypeId: 1,
  description: null,
  amount: '120.00',
  invoice: null,
  items: [
    {
      id: 1,
      position: 1,
      supplyId: 5,
      supplyName: 'Pão',
      countUnit: 'un',
      typedAmount: '10',
      packageName: null,
      quantity: '10',
      expiresOn: null,
      enterStock: false,
    },
  ],
};

const form = (
  overrides: Partial<ExpenseFormSnapshot> = {},
): ExpenseFormSnapshot => ({
  values: { typeName: 'Gás', amount: '120', description: '' },
  items: [],
  types: [GAS],
  supplies: [supply(5, 'Pão')],
  isAdmin: false,
  editing: null,
  ...overrides,
});

const noInvoice: ExpenseInvoicePart = {
  fields: {},
  hasInvoice: false,
  confirmEntries: [],
};

describe('prepareExpense', () => {
  it('devolve o erro do cabeçalho sem olhar os itens', () => {
    const result = prepareExpense(
      form({ values: { typeName: ' ', amount: '1', description: '' } }),
      noInvoice,
    );
    expect(result).toEqual({
      ok: false,
      error: 'Informe o fornecedor ou conta',
    });
  });

  it('gasto novo sem itens não manda `items`', () => {
    const result = prepareExpense(form(), noInvoice);
    expect(result.ok && result.prepared.request).not.toHaveProperty('items');
  });

  it('itens digitados vão no pedido e os que entram no estoque na confirmação', () => {
    const result = prepareExpense(form({ items: [draft({})] }), noInvoice);
    expect(result.ok && result.prepared.request.items).toHaveLength(1);
    expect(result.ok && result.prepared.confirmEntries).toEqual([
      { label: '10 Pão' },
    ]);
  });

  it('o erro da linha volta como está', () => {
    const result = prepareExpense(
      form({ items: [draft({ typedAmount: '0' })] }),
      noInvoice,
    );
    expect(result).toMatchObject({ ok: false, error: /Quantidade inválida/ });
  });

  it('editar e apagar todos os itens manda `items: []`', () => {
    const result = prepareExpense(
      form({ editing: SAVED_WITH_ITEMS }),
      noInvoice,
    );
    expect(result.ok && result.prepared.request.items).toEqual([]);
  });

  it('com nota usa a confirmação da nota e tira os itens digitados do gasto salvo', () => {
    const invoice: ExpenseInvoicePart = {
      fields: { invoiceCode: '3526' },
      hasInvoice: true,
      confirmEntries: [{ label: '2 Queijo' }],
    };
    const result = prepareExpense(
      form({ editing: SAVED_WITH_ITEMS, items: [draft({})] }),
      invoice,
    );
    expect(result.ok && result.prepared).toMatchObject({
      request: { invoiceCode: '3526', items: [] },
      confirmEntries: [{ label: '2 Queijo' }],
    });
  });
});
