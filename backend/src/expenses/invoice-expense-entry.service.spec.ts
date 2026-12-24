import {
  ConflictException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { FakeNfcePageSource } from '../nfce/nfce-fakes.fixture.js';
import { nfcePageHtml, SAVED_PAGE } from '../nfce/nfce-page.fixture.js';
import type { NfceInvoice } from '../nfce/nfce-invoice.js';
import { readSavedNfcePage } from '../nfce/nfce-saved-page.js';
import type { InvoiceSupplyLink } from '../purchases/invoice-stock-entry.js';
import {
  ADMIN,
  buildInvoiceReader,
  FakeClosingLookup,
  FakeExpenseRepository,
  FakeExpenseTypeRepository,
} from './expense-fakes.fixture.js';
import { ExpenseInvoiceService } from './expense-invoice.service.js';
import { ExpenseTypeService } from './expense-type.service.js';
import { ExpenseService } from './expense.service.js';
import type { InvoiceExpense } from './expenses.api.js';
import { InvoiceExpenseEntryService } from './invoice-expense-entry.service.js';

const KEY = '35261011222333000181650010000012341123456780';
const CNPJ_ROOT = '11222333';
const PAGE = nfcePageHtml(SAVED_PAGE);
const TODAY = '2026-09-22';

function linkOf(
  code: string,
  supplyId: number,
  deductOnSale: boolean,
): InvoiceSupplyLink & { cnpjRoot: string } {
  return {
    cnpjRoot: CNPJ_ROOT,
    code,
    supplyId,
    supplyName: `Insumo ${supplyId}`,
    countUnit: 'un',
    baseQuantity: '1',
    unit: null,
    deductOnSale,
  };
}

/** Item 1 (bacon) controla estoque; item 2 (refri) está ligado sem controlar; item 3 sem ligação. */
function build() {
  const repo = new FakeExpenseRepository();
  repo.stockLinks.push(linkOf('1001', 10, true));
  repo.stockLinks.push(linkOf('7890000000017', 12, false));
  const pages = new FakeNfcePageSource();
  const typeRows = new FakeExpenseTypeRepository();
  const types = new ExpenseTypeService(typeRows);
  const closings = new FakeClosingLookup();
  const reader = buildInvoiceReader(repo, pages);
  const expenses = new ExpenseService(repo, closings, types, reader);
  const previews = new ExpenseInvoiceService(reader, repo, closings);
  const entry = new InvoiceExpenseEntryService(
    expenses,
    previews,
    reader,
    types,
    repo,
    closings,
  );
  return { entry, expenses, repo, pages, closings, typeRows };
}

const readInvoice = (): NfceInvoice => readSavedNfcePage(PAGE);

function expenseOf(change: Partial<InvoiceExpense> = {}): InvoiceExpense {
  return {
    invoice: readInvoice(),
    expenseTypeId: 3,
    description: 'Compra da semana',
    amount: '1279.14',
    choices: {
      outsidePositions: [2],
      itemDiscounts: [{ position: 1, discount: '1.00' }],
    },
    stockPositions: [1],
    businessDate: TODAY,
    ...change,
  };
}

describe('InvoiceExpenseEntryService.create', () => {
  it('grava o mesmo gasto que o Caixa com o HTML e as mesmas escolhas, sem buscar a página', async () => {
    const fromCashier = build();
    await fromCashier.expenses.create(ADMIN, {
      expenseTypeId: 3,
      description: 'Compra da semana',
      amount: '1279.14',
      invoiceCode: KEY,
      invoicePage: PAGE,
      outsidePositions: [2],
      itemDiscounts: [{ position: 1, discount: '1.00' }],
      invoiceStock: [{ position: 1, expiresOn: null }],
    });
    const fromChat = build();
    const created = await fromChat.entry.create(ADMIN, expenseOf());

    expect(created).toEqual({ id: 1, amount: '1279.14' });
    expect(fromChat.repo.records).toEqual(fromCashier.repo.records);
    const storedOf = (repo: FakeExpenseRepository) =>
      repo.invoices.map(({ stockEnteredAt, ...stored }) => ({
        ...stored,
        entered: stockEnteredAt !== null,
      }));
    expect(storedOf(fromChat.repo)).toEqual(storedOf(fromCashier.repo));
    expect(fromChat.repo.lots).toHaveLength(1);
    expect(fromChat.repo.lots).toEqual(fromCashier.repo.lots);
    expect(fromChat.repo.events.get(1)?.[0].details).toEqual(
      fromCashier.repo.events.get(1)?.[0].details,
    );
    expect(fromChat.pages.queries).toEqual([]);
  });

  it('lança na noite pedida', async () => {
    const { entry, closings } = build();
    await entry.create(ADMIN, expenseOf({ businessDate: '2026-09-20' }));
    expect(closings.askedDates).toEqual(['2026-09-20']);
  });

  it('nota já usada em outro gasto vira 409', async () => {
    const { entry, repo } = build();
    await entry.create(ADMIN, expenseOf());
    await expect(entry.create(ADMIN, expenseOf())).rejects.toThrow(
      ConflictException,
    );
    expect(repo.records).toHaveLength(1);
  });

  it('tipo inativo é recusado como no Caixa', async () => {
    const { entry } = build();
    await expect(
      entry.create(ADMIN, expenseOf({ expenseTypeId: 2 })),
    ).rejects.toThrow(/inativo/);
  });
});

describe('InvoiceExpenseEntryService.assertUnused', () => {
  it('diz o gasto e a noite da nota já lançada; chave livre passa', async () => {
    const { entry } = build();
    await expect(entry.assertUnused(KEY)).resolves.toBeUndefined();
    await entry.create(ADMIN, expenseOf());
    await expect(entry.assertUnused(KEY)).rejects.toThrow(
      'Essa nota já está no gasto #1 (noite de 22/09)',
    );
  });
});

describe('InvoiceExpenseEntryService.summarize', () => {
  it('tira do valor o item de fora, com o desconto pela regra do Caixa', async () => {
    const { entry } = build();
    const summary = await entry.summarize(readInvoice(), {
      outsidePositions: [2],
      itemDiscounts: [{ position: 1, discount: '1.00' }],
    });
    // 1.320,00 - (41,88 - (5,62 - 1,00)) = 1.282,74
    expect(summary.businessAmount).toBe('1282.74');
    expect(summary.vendorName).toBe('MERCADO EXEMPLO & FILHOS LTDA');
    expect(summary.stockCandidates.map((c) => c.position)).toEqual([1]);
  });

  it('sem item de fora, o valor é o "a pagar"', async () => {
    const { entry, repo } = build();
    repo.nicknames.set(CNPJ_ROOT, 'Exemplo');
    const summary = await entry.summarize(readInvoice(), {
      outsidePositions: [],
      itemDiscounts: [],
    });
    expect(summary.businessAmount).toBe('1320.00');
    expect(summary.vendorName).toBe('Exemplo');
  });

  it('com todos os itens de fora, dá o erro atual', async () => {
    const { entry } = build();
    await expect(
      entry.summarize(readInvoice(), {
        outsidePositions: [1, 2, 3],
        itemDiscounts: [],
      }),
    ).rejects.toThrow(UnprocessableEntityException);
  });

  it('sem ligação só o item da lanchonete sem insumo: nem o de fora, nem o ligado sem controle', async () => {
    const { entry } = build();
    const none = { outsidePositions: [], itemDiscounts: [] };
    const all = await entry.summarize(readInvoice(), none);
    expect(all.unlinkedPositions).toEqual([3]);
    const marked = await entry.summarize(readInvoice(), {
      ...none,
      outsidePositions: [3],
    });
    expect(marked.unlinkedPositions).toEqual([]);
  });
});

describe('InvoiceExpenseEntryService.start', () => {
  it('mercado novo: sem tipo, com o nome do mercado e a noite de hoje', async () => {
    const start = await build().entry.start(ADMIN, readInvoice());
    expect(start).toEqual({
      outsidePositions: [],
      expenseTypeId: null,
      description: 'MERCADO EXEMPLO & FILHOS LTDA',
      businessDate: TODAY,
    });
  });

  it('mercado conhecido: tipo, observação e itens de fora da última nota', async () => {
    const { entry } = build();
    await entry.create(ADMIN, expenseOf());
    const start = await entry.start(ADMIN, readInvoice());
    expect(start).toMatchObject({
      outsidePositions: [2],
      expenseTypeId: 3,
      description: 'Compra da semana',
    });
  });

  it('tipo sugerido inativo vira nulo', async () => {
    const { entry, typeRows } = build();
    await entry.create(ADMIN, expenseOf());
    typeRows.records[2].active = false;
    const start = await entry.start(ADMIN, readInvoice());
    expect(start.expenseTypeId).toBeNull();
  });
});

describe('InvoiceExpenseEntryService.activeTypes', () => {
  it('lista só os ativos, por nome', async () => {
    const { entry, typeRows } = build();
    typeRows.records.push({
      id: 4,
      name: 'Água',
      nameKey: 'agua',
      active: true,
    });
    expect(await entry.activeTypes()).toEqual([
      { id: 4, name: 'Água' },
      { id: 1, name: 'Gás' },
      { id: 3, name: 'Mercado' },
    ]);
  });
});
