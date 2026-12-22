import { FakeAssistantPrisma } from './fake-assistant-prisma.fixture.js';
import {
  PrismaAssistantRepository,
  toConversationMessage,
} from './prisma-assistant.repository.js';

const createdAt = new Date('2026-12-11T22:00:00.000Z');
const EMPTY = { cards: [], unverified: [], runId: null, refineOf: null };

describe('toConversationMessage', () => {
  it('converte a linha e mantém as fontes { tool, label }', () => {
    const row = {
      id: 7,
      role: 'ASSISTANT' as const,
      content: 'Você vende 42 pães por dia.',
      sources: [{ tool: 'GetSupplyConsumptionTool', label: 'Consumo de pão' }],
      ...EMPTY,
      createdAt,
    };

    expect(toConversationMessage(row)).toEqual({
      id: 7,
      role: 'ASSISTANT',
      content: 'Você vende 42 pães por dia.',
      sources: [{ tool: 'GetSupplyConsumptionTool', label: 'Consumo de pão' }],
      ...EMPTY,
      createdAt,
    });
  });

  it('descarta fonte fora do formato e jsonb que não é lista', () => {
    const odd = {
      id: 1,
      role: 'USER' as const,
      content: 'oi',
      ...EMPTY,
      createdAt,
    };

    const fromObject = toConversationMessage({
      ...odd,
      sources: { tool: 'x' },
    });
    const fromMixed = toConversationMessage({
      ...odd,
      sources: [{ tool: 'A', label: 'a' }, { tool: 3 }, 'texto', null],
    });

    expect(fromObject.sources).toEqual([]);
    expect(fromMixed.sources).toEqual([{ tool: 'A', label: 'a' }]);
  });

  it('cartões e marcas: só o que tem o formato fica', () => {
    const card = {
      kind: 'stock',
      v: 1,
      options: [],
      rows: [],
      leftOut: [],
      source: null,
    };
    const message = toConversationMessage({
      id: 2,
      role: 'ASSISTANT',
      content: 'ok',
      sources: [],
      cards: [card, { kind: 'stock' }, null],
      unverified: ['R$ 5,00', 3],
      runId: 9,
      refineOf: null,
      createdAt,
    });

    expect(message.cards).toEqual([card]);
    expect(message.unverified).toEqual(['R$ 5,00']);
    expect(message.runId).toBe(9);
  });
});

describe('PrismaAssistantRepository: canal da conversa', () => {
  it('grava o canal ao criar', async () => {
    const prisma = new FakeAssistantPrisma();
    const repository = new PrismaAssistantRepository(prisma.asClient());

    await repository.createConversation(1, 'WHATSAPP');

    expect(prisma.argsOf('assistantConversation', 'create')).toMatchObject([
      { data: { userId: 1, channel: 'WHATSAPP' } },
    ]);
  });

  it('procura a mais recente do usuário e do canal desde a hora dada', async () => {
    const prisma = new FakeAssistantPrisma();
    const repository = new PrismaAssistantRepository(prisma.asClient());

    const found = await repository.findRecentConversation(
      1,
      'WHATSAPP',
      createdAt,
    );

    expect(found).toBeNull();
    expect(prisma.argsOf('assistantConversation', 'findFirst')).toMatchObject([
      {
        where: {
          userId: 1,
          channel: 'WHATSAPP',
          lastMessageAt: { gte: createdAt },
        },
        orderBy: [{ lastMessageAt: 'desc' }, { id: 'desc' }],
      },
    ]);
  });
});

describe('PrismaAssistantRepository: subida do servidor', () => {
  it('fecha só as execuções abertas e apaga as conversas paradas de todos', async () => {
    const prisma = new FakeAssistantPrisma();
    prisma.deletedCount = 2;
    const repository = new PrismaAssistantRepository(prisma.asClient());

    expect(await repository.failRunning(createdAt)).toBe(2);
    expect(await repository.deleteAllIdleConversations(createdAt)).toBe(2);

    expect(prisma.argsOf('assistantRun', 'updateMany')).toEqual([
      {
        where: { status: 'RUNNING' },
        data: { status: 'FAILED', finishedAt: createdAt },
      },
    ]);
    expect(prisma.argsOf('assistantConversation', 'deleteMany')).toEqual([
      { where: { lastMessageAt: { lt: createdAt } } },
    ]);
  });
});
