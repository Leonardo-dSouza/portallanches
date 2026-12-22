import { PRODUCT_SALES_CARD } from '../domain/answer-cards.fixture.js';
import type { AnswerCard } from '../contracts/answer-parts.js';
import type { RunStepRecord } from '../contracts/assistant-run.js';
import { FakeAssistantPrisma } from './fake-assistant-prisma.fixture.js';
import {
  ASSISTANT_RUN_LOCK,
  PrismaAssistantRepository,
} from './prisma-assistant.repository.js';

const at = new Date('2026-12-20T22:00:00.000Z');
const CARD: AnswerCard = {
  ...PRODUCT_SALES_CARD,
  v: 1,
  options: [],
  source: { runId: 9, stepIndex: 1 },
};

const STEP: RunStepRecord = {
  index: 1,
  kind: 'TOOL',
  tool: 'get_product_sales',
  input: { busca: 'coca' },
  output: { found: true },
  outcome: 'ok',
  durationMs: 12,
  inputTokens: 0,
  outputTokens: 0,
  cachedTokens: 0,
};

function setup() {
  const prisma = new FakeAssistantPrisma();
  const repository = new PrismaAssistantRepository(prisma.asClient());
  return { prisma, repository };
}

describe('PrismaAssistantRepository (Etapa 1.5)', () => {
  it('addAnswer grava cartões, não conferidos, execução e origem', async () => {
    const { prisma, repository } = setup();
    await repository.addAnswer(3, {
      content: 'texto',
      originalContent: null,
      sources: [],
      cards: [CARD],
      unverified: ['R$ 7.183,50'],
      runId: 9,
      refineOf: 40,
      at,
    });
    const [create] = prisma.argsOf('assistantMessage', 'create');
    expect(create).toMatchObject({
      data: {
        conversationId: 3,
        cards: [CARD],
        unverified: ['R$ 7.183,50'],
        runId: 9,
        refineOf: 40,
      },
    });
  });

  it('findAnswerMessage filtra pelo dono e só resposta do assistente', async () => {
    const { prisma, repository } = setup();
    expect(await repository.findAnswerMessage(1, 5)).toBeNull();
    expect(prisma.argsOf('assistantMessage', 'findFirst')[0]).toMatchObject({
      where: { id: 5, role: 'ASSISTANT', conversation: { userId: 1 } },
    });
  });

  it('findAnswerMessage devolve os cartões conferidos do jsonb', async () => {
    const { prisma, repository } = setup();
    prisma.messageRow = {
      id: 5,
      conversationId: 3,
      runId: 9,
      content: 'Coca vendeu bem.',
      cards: [CARD, { lixo: true }, 'x'],
      unverified: ['R$ 5,00', 3],
    };
    expect(await repository.findAnswerMessage(1, 5)).toEqual({
      id: 5,
      conversationId: 3,
      runId: 9,
      content: 'Coca vendeu bem.',
      cards: [CARD],
      unverified: ['R$ 5,00'],
    });
  });

  it('addSteps grava os passos da execução', async () => {
    const { prisma, repository } = setup();
    await repository.addSteps(9, [STEP]);
    expect(prisma.argsOf('assistantRunStep', 'createMany')[0]).toMatchObject({
      data: [{ runId: 9, index: 1, kind: 'TOOL', tool: 'get_product_sales' }],
    });
  });

  it('addSteps sem passo nenhum não chama o banco', async () => {
    const { prisma, repository } = setup();
    await repository.addSteps(9, []);
    expect(prisma.ops()).toEqual([]);
  });

  it('findStep pela execução e índice', async () => {
    const { prisma, repository } = setup();
    prisma.stepRows = [STEP];
    expect(await repository.findStep(9, 1)).toEqual(STEP);
    expect(prisma.argsOf('assistantRunStep', 'findUnique')[0]).toMatchObject({
      where: { runId_index: { runId: 9, index: 1 } },
    });
  });

  it('listTrace: mensagem alheia ou inexistente é null', async () => {
    const { prisma, repository } = setup();
    expect(await repository.listTrace(1, 5)).toBeNull();
    expect(prisma.argsOf('assistantMessage', 'findFirst')[0]).toMatchObject({
      where: { id: 5, conversation: { userId: 1 } },
    });
  });

  it('listTrace: mensagem sem execução devolve rastro vazio', async () => {
    const { prisma, repository } = setup();
    prisma.messageRow = { runId: null, run: null };
    expect(await repository.listTrace(1, 5)).toEqual({ run: null, steps: [] });
  });

  it('listTrace: passos na ordem do índice', async () => {
    const { prisma, repository } = setup();
    const run = {
      model: 'claude-haiku-5-5',
      provider: 'anthropic',
      status: 'COMPLETED',
      durationMs: 2100,
      inputTokens: 900,
      outputTokens: 80,
      cachedTokens: 0,
      costMicroUsd: 1200,
      unverifiedCount: 0,
    };
    prisma.messageRow = { runId: 9, run };
    prisma.stepRows = [STEP];
    expect(await repository.listTrace(1, 5)).toEqual({ run, steps: [STEP] });
    expect(prisma.argsOf('assistantRunStep', 'findMany')[0]).toMatchObject({
      where: { runId: 9 },
      orderBy: { index: 'asc' },
    });
  });

  it('deleteStepsBefore apaga pelos passos de execuções antigas', async () => {
    const { prisma, repository } = setup();
    prisma.deletedCount = 4;
    expect(await repository.deleteStepsBefore(at)).toBe(4);
    expect(prisma.argsOf('assistantRunStep', 'deleteMany')[0]).toEqual({
      where: { run: { startedAt: { lt: at } } },
    });
  });

  it('startRunExclusive trava pelo usuário, confere e abre a execução', async () => {
    const { prisma, repository } = setup();
    prisma.runRows = [{ status: 'COMPLETED', startedAt: at, provider: 'none' }];
    const seen: unknown[] = [];
    const run = {
      userId: 1,
      conversationId: 3,
      provider: 'none',
      model: 'refine',
      startedAt: at,
    };
    await repository.startRunExclusive(run, at, (runs) => seen.push(...runs));
    expect(prisma.ops()).toEqual([
      '$.executeRaw',
      'assistantRun.findMany',
      'assistantRun.create',
    ]);
    expect(prisma.argsOf('$', 'executeRaw')[0]).toMatchObject({
      values: [ASSISTANT_RUN_LOCK, 1],
    });
    expect(seen).toEqual(prisma.runRows);
  });

  it('startRunExclusive: guard que recusa não abre execução', async () => {
    const { prisma, repository } = setup();
    const run = {
      userId: 1,
      conversationId: 3,
      provider: 'fake',
      model: 'm',
      startedAt: at,
    };
    const refuse = () => {
      throw new Error('ASSISTANT_BUSY');
    };
    await expect(repository.startRunExclusive(run, at, refuse)).rejects.toThrow(
      'ASSISTANT_BUSY',
    );
    expect(prisma.ops()).not.toContain('assistantRun.create');
  });
});
