import { HttpException } from '@nestjs/common';
import { toBusinessDate } from '../closing/business-date.js';
import { DeterministicAnswerService } from './deterministic-answer.service.js';
import { answerCardOf } from './domain/answer-card.js';
import { FakeAssistantRepository } from './persistence/assistant-fakes.fixture.js';
import { FakeShortcutRepository } from './persistence/learning-fakes.fixture.js';
import { RefineAnswerService } from './refine-answer.service.js';
import { MAX_SHORTCUTS, ShortcutsService } from './shortcuts.service.js';
import { fakeToolkit } from './toolkit/toolkit-fakes.fixture.js';
import { OWNER, OWNER_CONTEXT, PAO } from './tools/tool-fakes.fixture.js';

const ZONE = 'America/Sao_Paulo';
const OTHER_ADMIN = { id: 3, name: 'outro admin', role: 'ADMIN' as const };
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** Relógio que o teste avança: a ferramenta lê o mesmo "hoje". */
class FakeClock {
  // Quarta 16/12/2026, 19h em Brasília.
  at = new Date('2026-12-16T22:00:00.000Z');
  readonly now = () => this.at;
  readonly today = () => toBusinessDate(this.at, ZONE);
}

function setup() {
  const clock = new FakeClock();
  const repository = new FakeAssistantRepository(clock.now);
  const shortcuts = new FakeShortcutRepository(clock.now);
  const toolkit = fakeToolkit({ today: clock.today });
  const answers = new DeterministicAnswerService(
    toolkit,
    repository,
    clock.now,
    () => undefined,
  );
  const refiner = new RefineAnswerService(repository, answers, clock.now);
  const service = new ShortcutsService(
    shortcuts,
    repository,
    answers,
    clock.now,
    ZONE,
  );
  const conversation = repository.seed({ userId: OWNER.id });
  return {
    clock,
    repository,
    shortcuts,
    toolkit,
    refiner,
    service,
    conversation,
  };
}

type Setup = ReturnType<typeof setup>;

/** Resposta com o cartão da ferramenta, apontando o passo gravado (como o runner grava). */
async function seedAnswer(
  ctx: Setup,
  tool: string,
  input: Record<string, unknown>,
): Promise<number> {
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
  return ctx.repository.addMessage(
    ctx.conversation.id,
    'ASSISTANT',
    'resposta',
    { cards: [card], runId: run.id },
  );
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

const STOCK_INPUT = { filtro: 'todos', insumoId: PAO };

describe('ShortcutsService', () => {
  it('fixa o cartão de "Esta semana" e, rodado na semana seguinte, mostra a semana nova', async () => {
    const ctx = setup();
    const asked = await seedAnswer(ctx, 'get_product_sales', { busca: 'coca' });
    const thisWeek = await ctx.refiner.refine(OWNER, asked, {
      cardIndex: 0,
      optionId: 'esta_semana',
    });

    const pinned = await ctx.service.create(OWNER, {
      messageId: thisWeek.id,
      cardIndex: 0,
    });
    ctx.clock.at = new Date(ctx.clock.at.getTime() + WEEK_MS);
    const answer = await ctx.service.run(OWNER, pinned.id, {
      conversationId: ctx.conversation.id,
    });

    expect(pinned).toEqual({
      id: pinned.id,
      label: 'Vendas de coca · esta semana',
      tool: 'get_product_sales',
    });
    expect(answer.cards[0]).toMatchObject({
      kind: 'product_sales',
      period: { from: '2026-12-21', to: '2026-12-23', label: 'esta semana' },
    });
    const detail = await ctx.repository.findConversation(
      OWNER.id,
      ctx.conversation.id,
    );
    expect(
      detail?.messages.slice(-2).map((item) => [item.role, item.content]),
    ).toEqual([
      ['USER', 'Vendas de coca · esta semana'],
      ['ASSISTANT', answer.content],
    ]);
    expect(ctx.repository.runs.at(-1)).toMatchObject({
      provider: 'none',
      model: 'shortcut',
    });
  });

  it('rótulo do dono, lista, renomeia e apaga', async () => {
    const ctx = setup();
    const asked = await seedAnswer(ctx, 'get_stock_status', STOCK_INPUT);

    const pinned = await ctx.service.create(OWNER, {
      messageId: asked,
      cardIndex: 0,
      label: 'Pão',
    });
    await ctx.service.rename(OWNER, pinned.id, { label: 'Pão do dia' });
    const renamed = await ctx.service.list(OWNER);
    await ctx.service.remove(OWNER, pinned.id);

    expect(renamed).toEqual([
      { id: pinned.id, label: 'Pão do dia', tool: 'get_stock_status' },
    ]);
    expect(await ctx.service.list(OWNER)).toEqual([]);
  });

  it(`o ${MAX_SHORTCUTS + 1}º atalho: 409 com o total`, async () => {
    const ctx = setup();
    const asked = await seedAnswer(ctx, 'get_stock_status', STOCK_INPUT);
    for (let index = 0; index < MAX_SHORTCUTS; index += 1) {
      await ctx.service.create(OWNER, { messageId: asked, cardIndex: 0 });
    }

    const rejected = await rejectionOf(
      ctx.service.create(OWNER, { messageId: asked, cardIndex: 0 }),
    );

    expect(rejected.status).toBe(409);
    expect(rejected.message).toContain(`${MAX_SHORTCUTS} perguntas salvas`);
  });

  it('atalho de outro usuário: 404 para rodar, renomear e apagar', async () => {
    const ctx = setup();
    const asked = await seedAnswer(ctx, 'get_stock_status', STOCK_INPUT);
    const pinned = await ctx.service.create(OWNER, {
      messageId: asked,
      cardIndex: 0,
    });
    const others = ctx.repository.seed({ userId: OTHER_ADMIN.id });

    const statuses = await Promise.all([
      rejectionOf(
        ctx.service.run(OTHER_ADMIN, pinned.id, { conversationId: others.id }),
      ),
      rejectionOf(ctx.service.rename(OTHER_ADMIN, pinned.id, { label: 'meu' })),
      rejectionOf(ctx.service.remove(OTHER_ADMIN, pinned.id)),
    ]);

    expect(statuses.map((item) => item.status)).toEqual([404, 404, 404]);
    expect(statuses[0].message).toContain(
      `Pergunta salva ${pinned.id} não encontrada`,
    );
    expect(await ctx.service.list(OWNER)).toHaveLength(1);
  });

  it('duplo clique em 10 s devolve a mesma resposta e grava uma vez; depois roda de novo', async () => {
    const ctx = setup();
    const asked = await seedAnswer(ctx, 'get_stock_status', STOCK_INPUT);
    const pinned = await ctx.service.create(OWNER, {
      messageId: asked,
      cardIndex: 0,
    });
    const target = { conversationId: ctx.conversation.id };
    const runsBefore = ctx.repository.runs.length;

    const first = await ctx.service.run(OWNER, pinned.id, target);
    ctx.clock.at = new Date(ctx.clock.at.getTime() + 2_000);
    const repeated = await ctx.service.run(OWNER, pinned.id, target);
    ctx.clock.at = new Date(ctx.clock.at.getTime() + 10_000);
    const later = await ctx.service.run(OWNER, pinned.id, target);

    expect(repeated.id).toBe(first.id);
    expect(later.id).not.toBe(first.id);
    expect(ctx.repository.runs).toHaveLength(runsBefore + 2);
  });

  it('rodar numa conversa de outro usuário: 404 e nada gravado', async () => {
    const ctx = setup();
    const asked = await seedAnswer(ctx, 'get_stock_status', STOCK_INPUT);
    const pinned = await ctx.service.create(OWNER, {
      messageId: asked,
      cardIndex: 0,
    });
    const others = ctx.repository.seed({ userId: OTHER_ADMIN.id });
    const runsBefore = ctx.repository.runs.length;

    const rejected = await rejectionOf(
      ctx.service.run(OWNER, pinned.id, { conversationId: others.id }),
    );

    expect(rejected.status).toBe(404);
    expect(ctx.repository.runs).toHaveLength(runsBefore);
  });

  it('cartão que não se fixa (consumo) ou resposta alheia: 422 e 404', async () => {
    const ctx = setup();
    const consumption = await seedAnswer(ctx, 'get_supply_consumption', {
      insumoId: PAO,
      periodo: { preset: 'esta_semana' },
    });

    const notPinnable = await rejectionOf(
      ctx.service.create(OWNER, { messageId: consumption, cardIndex: 0 }),
    );
    const alien = await rejectionOf(
      ctx.service.create(OTHER_ADMIN, { messageId: consumption, cardIndex: 0 }),
    );

    expect(notPinnable.status).toBe(422);
    expect(notPinnable.message).toContain('supply_consumption');
    expect(alien.status).toBe(404);
  });
});
