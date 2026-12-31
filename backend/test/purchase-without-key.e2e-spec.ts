import { Test, type TestingModule } from '@nestjs/testing';
import type { SessionUser } from '../src/auth/session-user.js';
import {
  INVOICE_EXPENSE_ENTRY,
  type InvoiceExpenseEntry,
} from '../src/expenses/expenses.api.js';
import { ExpenseService } from '../src/expenses/expense.service.js';
import { ExpensesModule } from '../src/expenses/expenses.module.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';
import {
  choicesOf,
  sampleReceipt,
} from '../src/invoice-chat/invoice-chat-fakes.fixture.js';
import { PrismaInvoiceDraftRepository } from '../src/invoice-chat/persistence/prisma-invoice-draft.repository.js';
import { PrismaModule } from '../src/prisma/prisma.module.js';
import { DATABASE_CLIENT } from '../src/prisma/prisma.service.js';
import { PurchaseService } from '../src/purchases/purchase.service.js';
import { PurchasesModule } from '../src/purchases/purchases.module.js';

// Cupom sem chave no Postgres de verdade: a CHECK, a leitura em Compras e a trava dos rascunhos iguais. Só roda num
// banco próprio, com "provas" no nome, porque apaga e cria dados.
const PROOF_DATABASE = /\/[^/?]*provas(?:\?|$)/;

const OCTOBER = ['2026-10-01', '2026-10-31'] as const;

let app: TestingModule;
let prisma: PrismaClient;
let entry: InvoiceExpenseEntry;
let purchases: PurchaseService;
let user: SessionUser;
let expenseTypeId: number;

async function clean(): Promise<void> {
  await prisma.$executeRawUnsafe(
    'TRUNCATE invoice_drafts, vendors, purchase_invoices, expenses, expense_events, supplies, expense_types, daily_closings, users RESTART IDENTITY CASCADE',
  );
}

async function seed(): Promise<void> {
  const { id, name } = await prisma.user.create({
    data: { name: 'Ana', username: 'ana', passwordHash: 'x', role: 'ADMIN' },
  });
  user = { id, name, role: 'ADMIN' };
  for (const dayGroup of ['TUE_THU', 'FRI_SUN'] as const)
    await prisma.motoboyRateSetting.create({
      data: {
        dayGroup,
        amount: '40',
        effectiveFrom: new Date('2020-01-01'),
        createdById: id,
      },
    });
  const type = await prisma.expenseType.create({
    data: { name: 'Mercado', nameKey: 'mercado' },
  });
  expenseTypeId = type.id;
}

async function saveReceipt(): Promise<void> {
  const invoice = sampleReceipt();
  const { businessDate } = await entry.start(user, invoice);
  await entry.create(user, {
    ...{ invoice, expenseTypeId, businessDate, stockPositions: [] },
    description: 'Mercado',
    amount: invoice.amountDue,
    choices: { outsidePositions: [], itemDiscounts: [], links: [] },
  });
}

beforeAll(async () => {
  if (!PROOF_DATABASE.test(process.env.DATABASE_URL ?? ''))
    throw new Error(
      'DATABASE_URL precisa apontar para um banco com "provas" no nome',
    );
  app = await Test.createTestingModule({
    imports: [PrismaModule, ExpensesModule, PurchasesModule],
  }).compile();
  await app.init();
  prisma = app.get(DATABASE_CLIENT);
  entry = app.get(INVOICE_EXPENSE_ENTRY, { strict: false });
  purchases = app.get(PurchaseService, { strict: false });
});

beforeEach(async () => {
  await clean();
  await seed();
});

afterAll(async () => {
  if (!app) return;
  await clean();
  await app.close();
});

describe('cupom sem nota fiscal', () => {
  it('dois cupons sem chave cabem juntos, com os itens', async () => {
    await saveReceipt();
    await saveReceipt();
    expect(await prisma.purchaseInvoice.count()).toBe(2);
    const { items } = sampleReceipt();
    expect(await prisma.purchaseInvoiceItem.count()).toBe(items.length * 2);
  });

  it('Compras lê o cupom: lista e histórico do produto', async () => {
    await saveReceipt();
    const listed = JSON.stringify(await purchases.listInvoices(...OCTOBER));
    expect(listed).toContain('"number":null');
    const { vendorId } = await prisma.purchaseInvoice.findFirstOrThrow();
    const { code } = sampleReceipt().items[0];
    const history = await purchases.productHistory(
      String(vendorId),
      code,
      ...OCTOBER,
    );
    expect(JSON.stringify(history)).toContain('"invoiceNumber":null');
  });

  it('editar o gasto no Caixa mantém o cupom e os itens', async () => {
    await saveReceipt();
    const { id } = await prisma.expense.findFirstOrThrow();
    const expenses = app.get(ExpenseService, { strict: false });
    await expenses.replace(user, id, {
      expenseTypeId,
      description: 'Mercado, corrigido',
      amount: '10.00',
    });
    const kept = await prisma.purchaseInvoice.findFirstOrThrow({
      include: { items: true, expense: true },
    });
    expect(kept.accessKey).toBeNull();
    expect(kept.items).toHaveLength(sampleReceipt().items.length);
    expect(kept.expense.description).toBe('Mercado, corrigido');
  });

  it.each(['access_key', 'number', 'series'])(
    'só com %s preenchido, o banco recusa',
    async (column) => {
      await saveReceipt();
      await expect(
        prisma.$executeRawUnsafe(
          `UPDATE purchase_invoices SET ${column} = '1'`,
        ),
      ).rejects.toThrow(/purchase_invoices_key_or_receipt/);
    },
  );

  it('20 vezes, o mesmo cupom duas vezes ao mesmo tempo: um rascunho', async () => {
    const drafts = new PrismaInvoiceDraftRepository(prisma);
    for (let round = 1; round <= 20; round += 1) {
      await prisma.invoiceDraft.deleteMany();
      const add = () => drafts.add(user.id, sampleReceipt(), choicesOf());
      const results = await Promise.all([add(), add()]);
      expect(results.sort()).toEqual(['added', 'already_open']);
    }
  });
});
