import { HttpException } from '@nestjs/common';
import type { AnswerCard } from './contracts/answer-parts.js';
import { DeterministicAnswerService } from './deterministic-answer.service.js';
import { answerCardOf } from './domain/answer-card.js';
import { ItemAliasesService } from './item-aliases.service.js';
import { FakeAssistantRepository } from './persistence/assistant-fakes.fixture.js';
import { FakeAliasRepository } from './persistence/learning-fakes.fixture.js';
import { RefineAnswerService } from './refine-answer.service.js';
import { fakeToolkit } from './toolkit/toolkit-fakes.fixture.js';
import { FakeProductRecords } from './tools/product-fakes.fixture.js';
import { FakeSupplyCatalog } from './tools/supply-fakes.fixture.js';
import { OWNER, OWNER_CONTEXT } from './tools/tool-fakes.fixture.js';

const NOW = new Date('2026-12-16T22:00:00.000Z');
const OTHER_ADMIN = { id: 3, name: 'outro admin', role: 'ADMIN' as const };
const LEITE_EM_PO = 24;

function setup() {
  const clock = () => NOW;
  const aliases = new FakeAliasRepository(clock);
  const repository = new FakeAssistantRepository(clock);
  const toolkit = fakeToolkit({ aliases });
  const answers = new DeterministicAnswerService(
    toolkit,
    repository,
    clock,
    () => undefined,
  );
  const refiner = new RefineAnswerService(repository, answers, clock);
  const products = new FakeProductRecords({ aliases });
  const supplies = new FakeSupplyCatalog(undefined, aliases);
  const service = new ItemAliasesService(
    aliases,
    repository,
    products,
    supplies,
  );
  const conversation = repository.seed({ userId: OWNER.id });
  return { aliases, repository, toolkit, refiner, service, conversation };
}

type Setup = ReturnType<typeof setup>;

/** Resposta com o cartão da ferramenta, apontando o passo gravado (como o runner grava). */
async function seedAnswer(
  ctx: Setup,
  tool: string,
  input: Record<string, unknown>,
): Promise<{ messageId: number; card: AnswerCard }> {
  const run = ctx.repository.seedRun({
    userId: OWNER.id,
    conversationId: ctx.conversation.id,
  });
  const outcome = await ctx.toolkit.run(tool, input, OWNER_CONTEXT);
  if (!outcome.ok || !outcome.card) throw new Error(`sem cartão: ${tool}`);
  await ctx.repository.addSteps(run.id, [
    {
      index: 0,
      kind: 'TOOL',
      tool,
      input,
      output: outcome.output,
      outcome: 'ok',
      durationMs: 5,
      inputTokens: 0,
      outputTokens: 0,
      cachedTokens: 0,
    },
  ]);
  const card = answerCardOf(outcome.card, { runId: run.id, stepIndex: 0 });
  const messageId = ctx.repository.addMessage(
    ctx.conversation.id,
    'ASSISTANT',
    'resposta',
    { cards: [card], runId: run.id },
  );
  return { messageId, card };
}

async function rejectionOf(
  pending: Promise<unknown>,
): Promise<{ status: number; message: string }> {
  try {
    await pending;
  } catch (error) {
    if (error instanceof HttpException) {
      return { status: error.getStatus(), message: error.message };
    }
    throw error;
  }
  throw new Error('esperado recusa, mas passou');
}

describe('ItemAliasesService', () => {
  it('"leite ninho": sugestão, "Lembrar que …", e a busca seguinte acha Leite em Pó pelo apelido', async () => {
    const ctx = setup();
    const asked = await seedAnswer(ctx, 'get_product_sales', {
      busca: 'leite ninho',
    });
    const picked = await ctx.refiner.refine(OWNER, asked.messageId, {
      cardIndex: 0,
      optionId: `suggest-${LEITE_EM_PO}`,
    });
    const remember = picked.cards[0].options.find(
      (option) => option.kind === 'remember_alias',
    );

    const learned = await ctx.service.learn(OWNER, {
      messageId: picked.id,
      cardIndex: 0,
      optionId: remember?.id,
    });
    const again = await ctx.toolkit.run(
      'get_product_sales',
      { busca: 'Leite Ninho' },
      OWNER_CONTEXT,
    );

    expect(remember?.label).toBe('Lembrar que leite ninho é Leite em Pó');
    expect(learned).toEqual({
      id: expect.any(Number),
      kind: 'PRODUCT',
      alias: 'leite ninho',
      items: [
        {
          id: LEITE_EM_PO,
          name: 'Leite em Pó',
          category: 'Laticínios',
          active: true,
        },
      ],
    });
    expect(again.ok && again.output).toMatchObject({
      found: true,
      rows: [{ id: LEITE_EM_PO }],
      similarCount: 0,
    });
  });

  it('opção que não é "Lembrar que …": 422 e nada gravado', async () => {
    const ctx = setup();
    const asked = await seedAnswer(ctx, 'get_product_sales', { busca: 'coca' });

    const rejected = await rejectionOf(
      ctx.service.learn(OWNER, {
        messageId: asked.messageId,
        cardIndex: 0,
        optionId: 'esta_semana',
      }),
    );

    expect(rejected.status).toBe(422);
    expect(rejected.message).toContain('"esta_semana"');
    expect(rejected.message).toContain('remember_alias');
    expect(await ctx.service.list()).toEqual([]);
  });

  it('resposta de outro usuário: 404', async () => {
    const ctx = setup();
    const asked = await seedAnswer(ctx, 'get_product_sales', {
      busca: 'coca',
      produtoIds: [1],
    });

    const rejected = await rejectionOf(
      ctx.service.learn(OTHER_ADMIN, {
        messageId: asked.messageId,
        cardIndex: 0,
        optionId: 'remember',
      }),
    );

    expect(rejected).toMatchObject({ status: 404 });
    expect(rejected.message).toContain(
      `Mensagem ${asked.messageId} não encontrada`,
    );
  });

  it('lista: item desativado some do apelido e apelido sem item válido não aparece', async () => {
    const ctx = setup();
    await ctx.aliases.save({
      kind: 'PRODUCT',
      alias: 'coquinha',
      itemIds: [1, 6],
      createdBy: 1,
    });
    await ctx.aliases.save({
      kind: 'PRODUCT',
      alias: 'sumiu',
      itemIds: [6, 999],
      createdBy: 1,
    });
    await ctx.aliases.save({
      kind: 'SUPPLY',
      alias: 'mucarela',
      itemIds: [12],
      createdBy: 1,
    });

    const listed = await ctx.service.list();

    expect(
      listed.map((alias) => [
        alias.kind,
        alias.alias,
        alias.items.map((item) => item.name),
      ]),
    ).toEqual([
      ['PRODUCT', 'coquinha', ['Coca-Cola Lata']],
      ['SUPPLY', 'mucarela', ['Queijo mussarela']],
    ]);
  });

  it('apagar: some da lista; id que não existe é 404', async () => {
    const ctx = setup();
    const saved = await ctx.aliases.save({
      kind: 'SUPPLY',
      alias: 'mucarela',
      itemIds: [12],
      createdBy: 1,
    });

    await ctx.service.remove(saved.id);
    const rejected = await rejectionOf(ctx.service.remove(saved.id));

    expect(await ctx.service.list()).toEqual([]);
    expect(rejected.status).toBe(404);
    expect(rejected.message).toContain(`Apelido ${saved.id} não encontrado`);
  });
});
