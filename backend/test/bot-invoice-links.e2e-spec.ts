import { Test, type TestingModule } from '@nestjs/testing';
import type { SessionUser } from '../src/auth/session-user.js';
import { ExpenseService } from '../src/expenses/expense.service.js';
import { ExpensesModule } from '../src/expenses/expenses.module.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';
import {
  INVOICE_CHAT,
  type InvoiceChat,
  type InvoiceReply,
} from '../src/invoice-chat/invoice-chat.api.js';
import { InvoiceChatModule } from '../src/invoice-chat/invoice-chat.module.js';
import {
  nfcePageHtml,
  nfcePastedText,
  SAVED_PAGE,
  type FixturePage,
} from '../src/nfce/nfce-page.fixture.js';
import { PrismaModule } from '../src/prisma/prisma.module.js';
import { DATABASE_CLIENT } from '../src/prisma/prisma.service.js';
import { PurchaseService } from '../src/purchases/purchase.service.js';
import { PurchasesModule } from '../src/purchases/purchases.module.js';

// Provas da ligação de item pelo bot no Postgres de verdade: a transação única do gasto, das ligações e do rascunho
// não existe nos testes em memória. Só roda num banco próprio, com "provas" no nome, porque apaga e cria dados:
//   DATABASE_URL=…/portallanches_bot_provas npx vitest run --config vitest.config.e2e.ts test/bot-invoice-links.e2e-spec.ts
const PROOF_DATABASE = /\/[^/?]*provas(?:\?|$)/;
const COLA = '7890000000017';
const BOX = '2002';
const KEY = '35261011222333000181650010000012341123456780';
const NEXT: Partial<FixturePage> = {
  number: '9876',
  accessKey: '3526 1011 2223 3300 0181 6500 1000 0098 7611 2345 6789',
};
const quiet = async (): Promise<void> => undefined;

let app: TestingModule;
let prisma: PrismaClient;
let chat: InvoiceChat;
let expenses: ExpenseService;
let purchases: PurchaseService;
let user: SessionUser;
let typeId: number;
let last: InvoiceReply;

async function clean(): Promise<void> {
  await prisma.$executeRawUnsafe(
    'TRUNCATE invoice_drafts, vendors, vendor_item_links, vendor_item_skips, purchase_invoices, expenses, expense_events, stock_lots, stock_movements, stock_oversales, supplies, supply_packages, expense_types, daily_closings, users RESTART IDENTITY CASCADE',
  );
}

async function seed(): Promise<void> {
  const { id, name } = await prisma.user.create({
    data: { name: 'Ana', username: 'ana', passwordHash: 'x', role: 'ADMIN' },
  });
  user = { id, name, role: 'ADMIN' };
  // Sem a diária cadastrada, a noite não abre.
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
  typeId = type.id;
  for (const supply of ['Refrigerante Prova Lata', 'Refrigerante Prova 2L'])
    await prisma.supply.create({
      data: {
        name: supply,
        nameKey: supply.toLowerCase(),
        countUnit: 'un',
        deductOnSale: true,
      },
    });
}

async function say(text: string): Promise<string> {
  const reply = await chat.text(user, text, quiet);
  if (!reply) throw new Error(`"${text}" não foi entendido`);
  last = reply;
  return reply.text;
}

const press = async (id: string): Promise<string> =>
  (await chat.button(user, id)).text;

/** Nota colada, com o tipo escolhido e o item 2 ligado à lata, 1 por unidade; devolve o id do Confirmar. */
async function linked(page: Partial<FixturePage> = {}): Promise<string> {
  await say(nfcePastedText({ ...SAVED_PAGE, ...page }));
  await say('tipo 1');
  await say('ligar 2');
  await say('refrigerante prova lata');
  expect(await say('1')).toContain('entram 12 un');
  return last.buttons[0].id;
}

const counts = async () => ({
  expenses: await prisma.expense.count(),
  links: await prisma.vendorItemLink.count(),
  skips: await prisma.vendorItemSkip.count(),
  lots: await prisma.stockLot.count(),
  drafts: await prisma.invoiceDraft.count(),
});
const NOTHING = { expenses: 0, links: 0, skips: 0, lots: 0, drafts: 1 };
const SAVED = { expenses: 1, links: 1, skips: 0, lots: 1, drafts: 0 };

beforeAll(async () => {
  if (!PROOF_DATABASE.test(process.env.DATABASE_URL ?? ''))
    throw new Error(
      'DATABASE_URL precisa apontar para um banco com "provas" no nome',
    );
  app = await Test.createTestingModule({
    imports: [PrismaModule, InvoiceChatModule, ExpensesModule, PurchasesModule],
  }).compile();
  await app.init();
  prisma = app.get(DATABASE_CLIENT);
  chat = app.get(INVOICE_CHAT, { strict: false });
  expenses = app.get(ExpenseService, { strict: false });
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

describe('ligar item pelo bot', () => {
  it('nada no banco antes do Confirmar; depois, gasto, ligação e lote juntos', async () => {
    const confirm = await linked();
    expect(await counts()).toEqual(NOTHING);
    expect(await press(confirm)).toContain('Estoque: Refrigerante Prova Lata');
    expect(await counts()).toEqual(SAVED);
  });

  it('10 vezes, dois Confirmar juntos: um gasto só', async () => {
    for (let round = 1; round <= 10; round += 1) {
      await clean();
      await seed();
      const confirm = await linked();
      await Promise.all([press(confirm), press(confirm)]);
      expect(await counts()).toEqual(SAVED);
    }
  });

  it('erro ao gravar a ligação desfaz o gasto e o lote; tocar de novo grava', async () => {
    const confirm = await linked();
    await prisma.$executeRawUnsafe(
      'ALTER TABLE vendor_item_links ADD CONSTRAINT prova_falha CHECK (false)',
    );
    try {
      expect(await press(confirm)).toContain('Não consegui');
      expect(await counts()).toEqual(NOTHING);
    } finally {
      await prisma.$executeRawUnsafe(
        'ALTER TABLE vendor_item_links DROP CONSTRAINT prova_falha',
      );
    }
    await press(confirm);
    expect(await counts()).toEqual(SAVED);
  });

  it('lote e custo iguais aos do Caixa com a ligação já gravada; cancelar estorna', async () => {
    await press(await linked());
    const lotFields = { supplyId: true, quantity: true, unitCost: true };
    const fromBot = await prisma.stockLot.findFirstOrThrow({
      select: lotFields,
    });
    const { id } = await prisma.expense.findFirstOrThrow();
    await expenses.cancel(user, id);
    expect(await prisma.stockLot.findFirst()).toMatchObject({
      remaining: expect.objectContaining({ d: [0] }),
    });
    await prisma.purchaseInvoice.deleteMany();
    await expenses.create(user, {
      expenseTypeId: typeId,
      description: 'Caixa',
      amount: '1320.00',
      invoiceCode: KEY,
      invoicePage: nfcePageHtml(SAVED_PAGE),
      invoiceStock: [{ position: 2, expiresOn: null }],
    });
    const fromCashier = await prisma.stockLot.findFirstOrThrow({
      select: lotFields,
      orderBy: { id: 'desc' },
    });
    expect(JSON.stringify(fromBot)).toBe(JSON.stringify(fromCashier));
  });

  it('a próxima nota da loja já vem ligada, e o "não ligar" é lembrado até alguém ligar', async () => {
    await linked();
    await say('ligar 3');
    await say('não ligar');
    await say('confirmar');
    expect(await counts()).toMatchObject({ links: 1, skips: 1 });
    await say(nfcePastedText({ ...SAVED_PAGE, ...NEXT }));
    expect(last.note).toContain('Refrigerante Prova Lata');
    expect(last.buttons.map(({ title }) => title)).toContain('Ligar itens (1)');
    const { id: vendorId } = await prisma.vendor.findFirstOrThrow();
    await purchases.saveItemLink(user.id, {
      vendorId,
      code: BOX,
      supplyId: 2,
      baseQuantity: '1',
      productName: 'Caixa térmica',
    });
    expect(await counts()).toMatchObject({ links: 2, skips: 0 });
  });

  it('ligado em Compras durante a conversa: não grava por cima e mostra de novo', async () => {
    await press(await linked());
    await prisma.vendorItemLink.deleteMany();
    const confirm = await linked(NEXT);
    const { id: vendorId } = await prisma.vendor.findFirstOrThrow();
    const link = { vendorId, code: COLA, supplyId: 2, baseQuantity: '1' };
    await purchases.saveItemLink(user.id, { ...link, productName: 'Cola' });
    const reply = await chat.button(user, confirm);
    expect(reply.note).toContain('vale o que está lá');
    expect(await prisma.expense.count()).toBe(1);
    expect(await prisma.vendorItemLink.findFirst()).toMatchObject({
      supplyId: 2,
    });
  });
});
