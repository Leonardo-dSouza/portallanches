import { BadRequestException, ConflictException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { costKeysIn } from '../auth/cost-keys.fixture.js';
import { FakeNfcePageSource } from '../nfce/nfce-fakes.fixture.js';
import { nfcePageHtml, SAMPLE_PAGE } from '../nfce/nfce-page.fixture.js';
import {
  ADMIN,
  CAIXA,
  FakeClosingLookup,
  FakeExpenseRepository,
  FakeExpenseTypeRepository,
  buildInvoiceReader,
} from './expense-fakes.fixture.js';
import { COUPON_PAGE } from './discounted-coupon.fixture.js';
import { ExpenseInvoiceService } from './expense-invoice.service.js';
import { ExpenseTypeService } from './expense-type.service.js';
import { ExpenseService } from './expense.service.js';

const KEY = '35261011222333000181650010000012341123456780';
const OTHER_KEY = '35261011222333000181650010000098761123456789';
const CNPJ_ROOT = '11222333';

const COCA_FARDO_PAGE = {
  ...SAMPLE_PAGE,
  items: [
    {
      description: 'REFRI COCA 2L FARDO',
      code: '7890000000017',
      quantity: '1',
      unit: 'FD',
      unitPrice: '41,88',
      total: '41,88',
    },
    {
      description: 'BACON EXEMPLO kg',
      code: '1001',
      quantity: '1,234',
      unit: 'KG',
      unitPrice: '39,9',
      total: '49,24',
    },
  ],
  itemsTotal: '91,12',
  discount: '0,00',
  amountDue: '91,12',
};

function build() {
  const repo = new FakeExpenseRepository();
  const pages = new FakeNfcePageSource()
    .serve(KEY, nfcePageHtml(COCA_FARDO_PAGE))
    .serve(OTHER_KEY, nfcePageHtml(COCA_FARDO_PAGE));
  const reader = buildInvoiceReader(repo, pages);
  const closings = new FakeClosingLookup();
  const types = new ExpenseTypeService(new FakeExpenseTypeRepository());
  const expenses = new ExpenseService(repo, closings, types, reader);
  const invoices = new ExpenseInvoiceService(reader, repo, closings);
  return { expenses, invoices, repo };
}

function linkCocaAndBacon(repo: FakeExpenseRepository) {
  repo.stockLinks.push(
    {
      cnpjRoot: CNPJ_ROOT,
      code: '7890000000017',
      supplyId: 30,
      supplyName: 'Coca-Cola 2L',
      countUnit: 'un',
      baseQuantity: '6',
      unit: null,
      deductOnSale: true,
    },
    {
      cnpjRoot: CNPJ_ROOT,
      code: '1001',
      supplyId: 20,
      supplyName: 'Bacon',
      countUnit: 'kg',
      baseQuantity: '1',
      unit: null,
      deductOnSale: false,
    },
  );
}

describe('Nota do gasto entra no estoque (Task 6)', () => {
  it('prévia devolve stockCandidates só com itens da lanchonete ligados a insumo com deductOnSale, sem preço', async () => {
    const { invoices, repo } = build();
    linkCocaAndBacon(repo);

    const preview = await invoices.preview({ code: KEY });

    expect(preview.stockCandidates).toEqual([
      {
        position: 1,
        supplyId: 30,
        supplyName: 'Coca-Cola 2L',
        quantity: '6',
        countUnit: 'un',
      },
    ]);
    expect(costKeysIn([preview.stockCandidates])).toEqual([]);
  });

  it('prévia exclui item ligado que está marcado como fora da lanchonete', async () => {
    const { expenses, invoices, repo } = build();
    linkCocaAndBacon(repo);
    await expenses.create(CAIXA, {
      expenseTypeId: 3,
      amount: '49.24',
      invoiceCode: KEY,
      outsidePositions: [1],
    });

    const preview = await invoices.preview({ code: OTHER_KEY });
    expect(preview.stockCandidates).toEqual([]);
  });

  it('salvar gasto com invoiceStock cria lote na transação com validade, unitCost e marca a nota', async () => {
    const { expenses, repo } = build();
    linkCocaAndBacon(repo);

    const created = await expenses.create(CAIXA, {
      expenseTypeId: 3,
      amount: '91.12',
      invoiceCode: KEY,
      invoiceStock: [{ position: 1, expiresOn: '2026-12-20' }],
    });

    expect(created.invoice?.stockEnteredAt).not.toBeNull();
    expect(repo.lots).toHaveLength(1);
    expect(repo.lots[0]).toMatchObject({
      supplyId: 30,
      quantity: '6',
      remaining: '6',
      expiresOn: '2026-12-20',
      unitCost: '6.98',
    });
    expect(repo.lots[0].invoiceItemId).toBeGreaterThan(0);
  });

  it('candidatos da nota de um gasto salvo sem estoque, sem preço; vazio depois de lançar', async () => {
    const { expenses, repo } = build();
    linkCocaAndBacon(repo);
    const created = await expenses.create(CAIXA, {
      expenseTypeId: 3,
      amount: '91.12',
      invoiceCode: KEY,
    });

    const before = await expenses.invoiceStockCandidates(CAIXA, created.id);
    expect(before.map((c) => c.position)).toEqual([1]);
    expect(costKeysIn([before])).toEqual([]);

    await expenses.replace(CAIXA, created.id, {
      expenseTypeId: 3,
      amount: '91.12',
      invoiceStock: [{ position: 1, expiresOn: null }],
    });
    expect(await expenses.invoiceStockCandidates(CAIXA, created.id)).toEqual(
      [],
    );
  });

  it('candidatos ignoram item marcado como fora e gasto sem nota', async () => {
    const { expenses, repo } = build();
    linkCocaAndBacon(repo);
    const withOutside = await expenses.create(CAIXA, {
      expenseTypeId: 3,
      amount: '49.24',
      invoiceCode: KEY,
      outsidePositions: [1],
    });
    const plain = await expenses.create(CAIXA, {
      expenseTypeId: 3,
      amount: '10.00',
    });

    expect(
      await expenses.invoiceStockCandidates(CAIXA, withOutside.id),
    ).toEqual([]);
    expect(await expenses.invoiceStockCandidates(CAIXA, plain.id)).toEqual([]);
  });

  it('editar gasto com nota ainda sem stockEnteredAt lança lotes ao salvar', async () => {
    const { expenses, repo } = build();
    linkCocaAndBacon(repo);

    const created = await expenses.create(CAIXA, {
      expenseTypeId: 3,
      amount: '91.12',
      invoiceCode: KEY,
    });
    expect(created.invoice?.stockEnteredAt).toBeNull();

    const edited = await expenses.replace(CAIXA, created.id, {
      expenseTypeId: 3,
      amount: '91.12',
      invoiceStock: [{ position: 1, expiresOn: '2026-12-20' }],
    });

    expect(edited.invoice?.stockEnteredAt).not.toBeNull();
    expect(repo.lots).toHaveLength(1);
    expect(repo.lots[0].quantity).toBe('6');
  });

  it('rejeita posição que não é candidata com 400 citando a posição', async () => {
    const { expenses, repo } = build();
    linkCocaAndBacon(repo);

    // Posição 2 = Bacon (deductOnSale: false) → não candidata.
    await expect(
      expenses.create(CAIXA, {
        expenseTypeId: 3,
        amount: '91.12',
        invoiceCode: KEY,
        invoiceStock: [{ position: 2, expiresOn: null }],
      }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      expenses.create(CAIXA, {
        expenseTypeId: 3,
        amount: '91.12',
        invoiceCode: KEY,
        invoiceStock: [{ position: 2, expiresOn: null }],
      }),
    ).rejects.toThrow(/2/);

    // Posição 1 marcada como fora da lanchonete → não candidata.
    await expect(
      expenses.create(CAIXA, {
        expenseTypeId: 3,
        amount: '49.24',
        invoiceCode: KEY,
        outsidePositions: [1],
        invoiceStock: [{ position: 1, expiresOn: null }],
      }),
    ).rejects.toThrow(/1/);
  });

  it('lançar de novo numa nota já lançada no estoque devolve 409', async () => {
    const { expenses, repo } = build();
    linkCocaAndBacon(repo);

    const created = await expenses.create(CAIXA, {
      expenseTypeId: 3,
      amount: '91.12',
      invoiceCode: KEY,
      invoiceStock: [{ position: 1, expiresOn: null }],
    });

    await expect(
      expenses.replace(ADMIN, created.id, {
        expenseTypeId: 3,
        amount: '91.12',
        invoiceStock: [{ position: 1, expiresOn: null }],
      }),
    ).rejects.toThrow(ConflictException);
  });

  // Revisão de 2026-12-02: tirar/trocar a nota soltava os lotes do gasto (invoice_item_id vira
  // null), o cancelamento não os estornava mais e a mesma nota podia entrar de novo.
  it('tirar ou trocar a nota que já entrou no estoque devolve 409 e não mexe nos lotes', async () => {
    const { expenses, repo } = build();
    linkCocaAndBacon(repo);
    const created = await expenses.create(CAIXA, {
      expenseTypeId: 3,
      amount: '91.12',
      invoiceCode: KEY,
      invoiceStock: [{ position: 1, expiresOn: null }],
    });
    const edit = (invoiceCode: string | null) =>
      expenses.replace(ADMIN, created.id, {
        expenseTypeId: 3,
        amount: '91.12',
        invoiceCode,
      });

    await expect(edit(null)).rejects.toThrow(ConflictException);
    await expect(edit(OTHER_KEY)).rejects.toThrow(/já entrou no estoque/);
    expect(repo.lots).toHaveLength(1);
    expect(repo.lots[0].invoiceItemId).toBeGreaterThan(0);
  });

  it('nota ainda fora do estoque pode sair do gasto normalmente', async () => {
    const { expenses } = build();
    const created = await expenses.create(CAIXA, {
      expenseTypeId: 3,
      amount: '91.12',
      invoiceCode: KEY,
    });

    const edited = await expenses.replace(ADMIN, created.id, {
      expenseTypeId: 3,
      amount: '91.12',
      invoiceCode: null,
    });

    expect(edited.invoice).toBeNull();
  });

  // Revisão de 2026-12-02: o front não manda `items` com a nota, e o gasto ficava com os dois.
  it('prender nota em gasto com itens digitados sem mandar items devolve 400', async () => {
    const { expenses } = build();
    const created = await expenses.create(CAIXA, {
      expenseTypeId: 3,
      amount: '91.12',
      items: [{ supplyId: 11, typedAmount: 40, enterStock: false }],
    });

    await expect(
      expenses.replace(CAIXA, created.id, {
        expenseTypeId: 3,
        amount: '91.12',
        invoiceCode: KEY,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('prender nota mandando items vazio troca os itens pela nota', async () => {
    const { expenses } = build();
    const created = await expenses.create(CAIXA, {
      expenseTypeId: 3,
      amount: '91.12',
      items: [{ supplyId: 11, typedAmount: 40, enterStock: false }],
    });

    const edited = await expenses.replace(CAIXA, created.id, {
      expenseTypeId: 3,
      amount: '91.12',
      invoiceCode: KEY,
      items: [],
    });

    expect(edited.items).toEqual([]);
    expect(edited.invoice).not.toBeNull();
  });

  it('prender nota no lugar de itens que já entraram no estoque devolve 409', async () => {
    const { expenses } = build();
    const created = await expenses.create(CAIXA, {
      expenseTypeId: 3,
      amount: '91.12',
      items: [{ supplyId: 11, typedAmount: 40, enterStock: true }],
    });

    await expect(
      expenses.replace(CAIXA, created.id, {
        expenseTypeId: 3,
        amount: '91.12',
        invoiceCode: KEY,
        items: [],
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('cancelar o gasto estorna o saldo restante dos lotes nascidos da nota', async () => {
    const { expenses, repo } = build();
    linkCocaAndBacon(repo);

    const created = await expenses.create(CAIXA, {
      expenseTypeId: 3,
      amount: '91.12',
      invoiceCode: KEY,
      invoiceStock: [{ position: 1, expiresOn: null }],
    });
    repo.lots[0].remaining = '4';

    await expenses.cancel(CAIXA, created.id);

    expect(repo.lots[0].remaining).toBe('0');
    expect(repo.lots[0].reversedAt).not.toBeNull();
    expect(repo.movements.at(-1)).toMatchObject({
      lotId: repo.lots[0].id,
      kind: 'REVERSAL',
      quantity: '-4',
    });
  });
});

describe('Lote da nota com desconto por item (2026-12-19)', () => {
  const COCA_DISCOUNT = [{ position: 2, discount: '2.16' }];
  const COUPON_EXPENSE = {
    expenseTypeId: 3,
    amount: '254.68',
    invoiceCode: KEY,
  };

  function buildCoupon() {
    const repo = new FakeExpenseRepository();
    const pages = new FakeNfcePageSource().serve(
      KEY,
      nfcePageHtml(COUPON_PAGE),
    );
    const reader = buildInvoiceReader(repo, pages);
    const types = new ExpenseTypeService(new FakeExpenseTypeRepository());
    const expenses = new ExpenseService(
      repo,
      new FakeClosingLookup(),
      types,
      reader,
    );
    repo.stockLinks.push({
      cnpjRoot: CNPJ_ROOT,
      code: '1000000000028',
      supplyId: 30,
      supplyName: 'Refri 1L',
      countUnit: 'un',
      baseQuantity: '1',
      unit: null,
      deductOnSale: true,
    });
    return { expenses, repo };
  }

  it('lançar no estoque item com desconto usa o unitário pago', async () => {
    const { expenses, repo } = buildCoupon();
    await expenses.create(CAIXA, {
      ...COUPON_EXPENSE,
      itemDiscounts: COCA_DISCOUNT,
      invoiceStock: [{ position: 2, expiresOn: null }],
    });
    expect(repo.lots[0]).toMatchObject({ quantity: '6', unitCost: '6.79' });
  });

  it('desconto digitado na mesma edição que lança o estoque vale para o lote', async () => {
    const { expenses, repo } = buildCoupon();
    const created = await expenses.create(CAIXA, COUPON_EXPENSE);
    await expenses.replace(CAIXA, created.id, {
      expenseTypeId: 3,
      amount: '254.68',
      itemDiscounts: COCA_DISCOUNT,
      invoiceStock: [{ position: 2, expiresOn: null }],
    });
    expect(repo.lots[0]).toMatchObject({ unitCost: '6.79' });
  });

  it('desconto mudado depois do estoque lançado recalcula o custo do lote', async () => {
    const { expenses, repo } = buildCoupon();
    const created = await expenses.create(CAIXA, {
      ...COUPON_EXPENSE,
      invoiceStock: [{ position: 2, expiresOn: null }],
    });
    expect(repo.lots[0].unitCost).toBe('7.15');
    await expenses.replace(CAIXA, created.id, {
      expenseTypeId: 3,
      amount: '254.68',
      itemDiscounts: COCA_DISCOUNT,
    });
    expect(repo.lots[0].unitCost).toBe('6.7900');
  });
});
