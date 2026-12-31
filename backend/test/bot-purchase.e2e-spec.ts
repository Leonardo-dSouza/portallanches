import { Test, type TestingModule } from '@nestjs/testing';
import type { SessionUser } from '../src/auth/session-user.js';
import {
  BOT_ACTIONS,
  type ActionReply,
  type BotActions,
  type ChatMoment,
} from '../src/bot-actions/bot-actions.api.js';
import { BotActionsModule } from '../src/bot-actions/bot-actions.module.js';
import { ExpenseService } from '../src/expenses/expense.service.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';
import { PrismaModule } from '../src/prisma/prisma.module.js';
import { DATABASE_CLIENT } from '../src/prisma/prisma.service.js';
import { StockService } from '../src/stock/stock.service.js';

// Provas da compra pelo bot no Postgres de verdade: duas conexões, trava e desfazer não existem nos testes em
// memória. Só roda num banco próprio, com "provas" no nome, porque apaga e cria dados:
//   DATABASE_URL=…/portallanches_bot_provas npx vitest run --config vitest.config.e2e.ts test/bot-purchase.e2e-spec.ts
const PROOF_DATABASE = /\/[^/?]*provas(?:\?|$)/;
const MOMENT: ChatMoment = {
  openInvoices: 0,
  invoiceAskedUntil: null,
  sparing: false,
};
const ONE_ITEM =
  'comprei 2 caixas refrigerante prova 2 l 90 no Mercado Exemplo desconto 10';

let app: TestingModule;
let prisma: PrismaClient;
let actions: BotActions;
let expenses: ExpenseService;
let stock: StockService;
let user: SessionUser;
let typeId: number;

async function clean(): Promise<void> {
  await prisma.$executeRawUnsafe(
    'TRUNCATE bot_action_drafts, expenses, expense_items, expense_events, stock_lots, stock_movements, stock_oversales, supplies, supply_packages, expense_types, daily_closings, users RESTART IDENTITY CASCADE',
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
    data: { name: 'Mercadoria', nameKey: 'mercadoria' },
  });
  typeId = type.id;
  const packages = { create: [{ name: 'Caixa', quantity: '6' }] };
  const names = [
    'Refrigerante Prova 2 L',
    'Refrigerante Prova 1L',
    'Bacon Prova',
  ];
  for (const supply of names)
    await prisma.supply.create({
      data: {
        name: supply,
        nameKey: supply.toLowerCase(),
        countUnit: 'un',
        packages,
      },
    });
}

const say = async (text: string): Promise<ActionReply> => {
  const reply = await actions.text(user, text, MOMENT);
  if (!reply) throw new Error(`"${text}" não foi entendido como lançamento`);
  return reply;
};

const press = async (id: string): Promise<string> => {
  const reply = await actions.button(user, id, MOMENT);
  return 'text' in reply ? reply.text : reply.question;
};

/** Escreve a compra, escolhe o tipo e devolve o id do Confirmar. */
async function summarize(text: string): Promise<string> {
  let reply = await say(text);
  if (reply.text.includes('tipo do gasto')) reply = await say('1');
  const confirm = reply.buttons.find(({ title }) => title === 'Confirmar');
  if (!confirm) throw new Error(`sem Confirmar em: ${reply.text}`);
  return confirm.id;
}

describe('conversa em pedaços', () => {
  it('grava o mesmo que a tela, e só depois do "sim"', async () => {
    expect((await say('comprei 6 refrigerantes prova')).text).toBe(
      'Quanto foi, qual tamanho e em qual lugar?',
    );
    await say('69 reais, de 2l e no mercado exemplo');
    expect((await say('1')).text).toContain(
      'Posso gravar e adicionar no estoque?',
    );
    expect(await prisma.expense.count()).toBe(0);
    expect((await say('sim')).text).toContain('Pronto! Gasto #1 gravado');
    const { items, amount, description } =
      await prisma.expense.findFirstOrThrow({ include: { items: true } });
    expect(description).toBe('Refrigerante Prova 2 L · mercado exemplo');
    const [{ supplyId }] = items;
    const screen = await expenses.create(user, {
      expenseTypeId: typeId,
      description,
      amount: amount.toString(),
      items: [
        {
          supplyId,
          typedAmount: '6',
          packageName: null,
          amount: '69.00',
          enterStock: true,
        },
      ],
    });
    expect(await recordOf(1)).toEqual(await recordOf(screen.id));
  });

  it('depois de outro assunto, "sim" não grava e o botão ainda vale', async () => {
    const id = await summarize(ONE_ITEM);
    await actions.lookAway(user);
    expect(await actions.text(user, 'sim', MOMENT)).toBeNull();
    expect(await prisma.expense.count()).toBe(0);
    expect(await press(id)).toContain('gravado');
  });
});

/** O gasto com tudo o que ele gerou, sem ids nem horas. */
async function recordOf(id: number) {
  const expense = await prisma.expense.findUniqueOrThrow({
    where: { id },
    include: {
      items: { orderBy: { position: 'asc' }, include: { stockLots: true } },
      events: true,
    },
  });
  const plain = JSON.parse(JSON.stringify(expense), (key, value: unknown) =>
    /^(id|.*Id|.*At)$/.test(key) &&
    !/^(supplyId|expenseTypeId|createdById|closingId|userId|canceledAt)$/.test(
      key,
    )
      ? undefined
      : value,
  ) as unknown;
  return plain;
}

const balances = async () =>
  (await stock.list()).map(({ supplyId, quantity }) => [supplyId, quantity]);

beforeAll(async () => {
  if (!PROOF_DATABASE.test(process.env.DATABASE_URL ?? ''))
    throw new Error(
      'DATABASE_URL precisa apontar para um banco com "provas" no nome',
    );
  app = await Test.createTestingModule({
    imports: [PrismaModule, BotActionsModule],
  }).compile();
  await app.init();
  prisma = app.get(DATABASE_CLIENT);
  actions = app.get(BOT_ACTIONS, { strict: false });
  expenses = app.get(ExpenseService, { strict: false });
  stock = app.get(StockService, { strict: false });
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

const THREE_ITEMS =
  'comprei 2 caixas refrigerante prova 2 l por 60, 8 de 1L por 56 e 9 bacon prova por 27 no Mercado Exemplo desconto 10';
const ONLY_TOTAL =
  'comprei 2 caixas refrigerante prova 2 l, 8 de 1L e 9 bacon prova 143 no Mercado Exemplo';

describe.each([
  ['um item', ONE_ITEM, 1],
  ['três itens com valor', THREE_ITEMS, 3],
  ['três itens só com o total', ONLY_TOTAL, 3],
])('compra: %s', (_name, text, lots) => {
  it('20 vezes, dois Confirmar juntos: um gasto e um lote por item', async () => {
    await press(await summarize(text));
    for (let round = 2; round <= 21; round += 1) {
      const id = await summarize(text);
      const replies = await Promise.all([press(id), press(id)]);
      const saved = replies.filter((r) =>
        /^Pronto! Gasto #\d+ gravado/.test(r),
      );
      const repeated = replies.filter((r) => /^Já estava gravado/.test(r));
      expect([saved.length, repeated.length], replies.join(' | ')).toEqual([
        1, 1,
      ]);
      expect(await prisma.expense.count()).toBe(round);
      expect(await prisma.stockLot.count()).toBe(round * lots);
    }
  });

  it('20 vezes, dois "sim" juntos: um gasto e um lote por item', async () => {
    await press(await summarize(text));
    for (let round = 2; round <= 21; round += 1) {
      await summarize(text);
      const replies = await Promise.all(
        ['sim', 'sim'].map((yes) => actions.text(user, yes, MOMENT)),
      );
      const texts = replies.map((reply) => reply?.text ?? '');
      expect(
        texts.filter((said) => said.startsWith('Pronto! Gasto #')),
        texts.join(' | '),
      ).toHaveLength(1);
      expect(await prisma.expense.count()).toBe(round);
      expect(await prisma.stockLot.count()).toBe(round * lots);
    }
  });

  // Os dois tentam abrir a noite, e um perde pela data única: a mensagem manda tocar de novo, e aí ela diz qual é.
  it('primeiro lançamento da noite, dois Confirmar juntos: um gasto só', async () => {
    const id = await summarize(text);
    await Promise.all([press(id), press(id)]);
    expect(await prisma.expense.count()).toBe(1);
    expect(await prisma.stockLot.count()).toBe(lots);
    expect(await press(id)).toBe('Já estava gravado: gasto #1.');
  });

  it('erro ao gravar o último lote desfaz tudo; tocar de novo grava', async () => {
    const id = await summarize(text);
    const before = await balances();
    await failLot(lots);
    try {
      expect(await press(id)).toContain('Não consegui');
      expect(await prisma.expense.count()).toBe(0);
      expect(await prisma.expenseItem.count()).toBe(0);
      expect(await prisma.stockLot.count()).toBe(0);
      expect(await prisma.expenseEvent.count()).toBe(0);
      expect(await balances()).toEqual(before);
      expect(await prisma.botActionDraft.findFirst()).toMatchObject({
        status: 'OPEN',
      });
    } finally {
      await allowLots();
    }
    expect(await press(id)).toContain('Gasto #');
    expect(await prisma.stockLot.count()).toBe(lots);
  });

  it('gasto, itens, lotes, custo e evento iguais aos da tela', async () => {
    await press(await summarize(text));
    const bot = await prisma.expense.findFirstOrThrow({
      include: { items: true },
    });
    const items = bot.items.map((item) => ({
      supplyId: item.supplyId,
      typedAmount: item.typedAmount.toString(),
      packageName: item.packageName,
      amount: item.amount?.toString() ?? null,
      enterStock: true,
    }));
    const screen = await expenses.create(user, {
      expenseTypeId: typeId,
      description: bot.description,
      amount: bot.amount.toString(),
      items,
    });
    expect(await recordOf(bot.id)).toEqual(await recordOf(screen.id));
  });

  it('cancelar pela tela devolve o saldo', async () => {
    const before = await balances();
    await press(await summarize(text));
    const bot = await prisma.expense.findFirstOrThrow();
    expect(await balances()).not.toEqual(before);
    await expenses.cancel(user, bot.id);
    expect(await balances()).toEqual(before);
  });
});

/** Faz a gravação do lote número `nth` falhar dentro do banco. */
async function failLot(nth: number): Promise<void> {
  await prisma.$executeRawUnsafe(
    `CREATE OR REPLACE FUNCTION prova_falha() RETURNS trigger AS $$ BEGIN
       IF (SELECT count(*) FROM stock_lots) >= ${nth - 1} THEN RAISE EXCEPTION 'falha de prova'; END IF;
       RETURN NEW; END $$ LANGUAGE plpgsql`,
  );
  await prisma.$executeRawUnsafe(
    'CREATE TRIGGER prova_falha BEFORE INSERT ON stock_lots FOR EACH ROW EXECUTE FUNCTION prova_falha()',
  );
}

async function allowLots(): Promise<void> {
  await prisma.$executeRawUnsafe(
    'DROP TRIGGER IF EXISTS prova_falha ON stock_lots',
  );
  await prisma.$executeRawUnsafe('DROP FUNCTION IF EXISTS prova_falha');
}
