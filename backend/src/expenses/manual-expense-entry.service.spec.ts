import {
  ForbiddenException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { FakeNfcePageSource } from '../nfce/nfce-fakes.fixture.js';
import {
  ADMIN,
  buildInvoiceReader,
  CAIXA,
  FakeClosingLookup,
  FakeExpenseRepository,
  FakeExpenseTypeRepository,
} from './expense-fakes.fixture.js';
import { FakeExpenseHabits } from './expense-habits-fakes.fixture.js';
import { ExpenseTypeService } from './expense-type.service.js';
import { ExpenseService } from './expense.service.js';
import type { ManualExpense } from './expenses.api.js';
import { ManualExpenseEntryService } from './manual-expense-entry.service.js';

const NOW = new Date('2026-09-22T21:00:00Z');
const TODAY = '2026-09-22';

function build() {
  const repo = new FakeExpenseRepository();
  const typeRows = new FakeExpenseTypeRepository();
  const types = new ExpenseTypeService(typeRows);
  const closings = new FakeClosingLookup();
  const reader = buildInvoiceReader(repo, new FakeNfcePageSource());
  const expenses = new ExpenseService(repo, closings, types, reader);
  const habits = new FakeExpenseHabits(repo);
  const entry = new ManualExpenseEntryService(
    expenses,
    types,
    repo,
    habits,
    closings,
    () => NOW,
  );
  return { entry, expenses, repo, closings, typeRows, habits };
}

const nothing = async () => undefined;
const BREAD = {
  supplyId: 10,
  typedAmount: '2',
  packageName: 'pacote',
  amount: '30.00',
};

const expenseOf = (change: Partial<ManualExpense> = {}): ManualExpense => ({
  expenseTypeId: 3,
  description: 'Gelo · Mercado Exemplo',
  amount: '20.00',
  items: [],
  businessDate: TODAY,
  ...change,
});

describe('ManualExpenseEntryService.create', () => {
  it('grava o mesmo gasto, item, lote e evento da tela com as mesmas escolhas', async () => {
    const screen = build();
    await screen.expenses.create(
      ADMIN,
      {
        expenseTypeId: 3,
        description: 'Pão de Hambúrguer',
        amount: '30.00',
        items: [{ ...BREAD, enterStock: true }],
      },
      TODAY,
    );
    const chat = build();
    const created = await chat.entry.create(
      ADMIN,
      expenseOf({
        description: 'Pão de Hambúrguer',
        amount: '30.00',
        items: [BREAD],
      }),
      nothing,
    );

    expect(created).toEqual({ id: 1, amount: '30.00' });
    expect(chat.repo.records).toEqual(screen.repo.records);
    expect(chat.repo.items).toEqual(screen.repo.items);
    expect(chat.repo.lots).toHaveLength(1);
    expect(chat.repo.lots).toEqual(screen.repo.lots);
    expect(chat.repo.events.get(1)?.[0]).toMatchObject({
      details: screen.repo.events.get(1)?.[0].details,
    });
  });

  it('chama o último passo com o id e lança na noite pedida', async () => {
    const { entry, closings } = build();
    const saved: number[] = [];
    await entry.create(
      ADMIN,
      expenseOf({ businessDate: '2026-09-20' }),
      async (_tx, id) => void saved.push(id),
    );
    expect(saved).toEqual([1]);
    expect(closings.askedDates).toEqual(['2026-09-20']);
  });

  it('tipo desativado depois do resumo: diz qual, e nada é gravado', async () => {
    const { entry, repo } = build();
    await expect(
      entry.create(ADMIN, expenseOf({ expenseTypeId: 2 }), nothing),
    ).rejects.toThrow(UnprocessableEntityException);
    expect(repo.records).toEqual([]);
  });

  it('noite fechada: o ADMIN grava e ela continua fechada; o CAIXA não', async () => {
    const { entry, repo, closings } = build();
    closings.today = { ...closings.today, status: 'CLOSED' };
    await expect(entry.create(CAIXA, expenseOf(), nothing)).rejects.toThrow(
      ForbiddenException,
    );
    expect(repo.records).toEqual([]);
    await entry.create(ADMIN, expenseOf(), nothing);
    expect(repo.records).toHaveLength(1);
    expect(closings.today.status).toBe('CLOSED');
  });
});

describe('ManualExpenseEntryService: sugestões', () => {
  it('tipos ativos, do mais usado nos últimos 90 dias para o menos', async () => {
    const { entry, habits } = build();
    expect((await entry.activeTypes()).map(({ id }) => id)).toEqual([1, 3]);
    habits.uses = new Map([
      [3, 5],
      [1, 2],
    ]);
    expect(await entry.activeTypes()).toEqual([
      { id: 3, name: 'Mercado' },
      { id: 1, name: 'Gás' },
    ]);
    expect(habits.askedSince[0]).toEqual(new Date('2026-06-24T21:00:00Z'));
  });

  it('só insumos com controle de estoque', async () => {
    const supplies = await build().entry.controlledSupplies();
    expect(supplies.map(({ id }) => id)).toEqual([10, 11]);
  });

  it('último gasto parecido: pelo insumo ou pela descrição, sem os cancelados', async () => {
    const { entry, expenses } = build();
    await entry.create(ADMIN, expenseOf({ items: [BREAD] }), nothing);
    await entry.create(ADMIN, expenseOf({ expenseTypeId: 1 }), nothing);
    const byItem = () => entry.lastLike({ supplyId: null, item: 'gelo' });

    expect(await entry.lastLike({ supplyId: 10, item: 'pão' })).toEqual({
      expenseTypeId: 3,
      description: 'Gelo · Mercado Exemplo',
    });
    expect((await byItem())?.expenseTypeId).toBe(1);
    await expenses.cancel(ADMIN, 2);
    expect((await byItem())?.expenseTypeId).toBe(3);
    expect(await entry.lastLike({ supplyId: 11, item: 'gelo' })).toBeNull();
  });
});

describe('ManualExpenseEntryService.night', () => {
  it('soma só o que não foi cancelado e diz se fechou', async () => {
    const { entry, expenses, closings } = build();
    await entry.create(ADMIN, expenseOf(), nothing);
    await entry.create(ADMIN, expenseOf({ amount: '5.50' }), nothing);
    await expenses.cancel(ADMIN, 1);
    expect(await entry.night(ADMIN)).toEqual({
      businessDate: TODAY,
      closed: false,
      total: '5.50',
    });
    closings.today = { ...closings.today, status: 'CLOSED' };
    expect((await entry.night(ADMIN, '2026-09-20')).closed).toBe(true);
    expect(closings.askedDates.at(-1)).toBe('2026-09-20');
  });
});
