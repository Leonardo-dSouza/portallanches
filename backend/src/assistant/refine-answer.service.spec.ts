import { HttpException } from '@nestjs/common';
import type {
  AssistantLogEntry,
  AssistantFailureEntry,
} from './assistant-log.js';
import type { AnswerCard } from './contracts/answer-parts.js';
import type { RunStepRecord } from './contracts/assistant-run.js';
import { DeterministicAnswerService } from './deterministic-answer.service.js';
import { answerCardOf } from './domain/answer-card.js';
import { DAILY_QUESTION_LIMIT } from './domain/assistant-quota.js';
import { cardText } from './domain/card-text.js';
import { FakeAssistantRepository } from './persistence/assistant-fakes.fixture.js';
import { RefineAnswerService } from './refine-answer.service.js';
import { fakeToolkit } from './toolkit/toolkit-fakes.fixture.js';
import { OWNER, OWNER_CONTEXT, PAO } from './tools/tool-fakes.fixture.js';

// Quarta 16/12/2026, 19h em Brasília (o "hoje" das ferramentas de mentira).
const NOW = new Date('2026-12-16T22:00:00.000Z');
const OTHER_ADMIN = { id: 3, name: 'outro admin', role: 'ADMIN' as const };
const CONSUMPTION = {
  insumoId: PAO,
  periodo: { preset: 'ultimas_4_semanas' },
};

/** Relógio que o teste avança (janela do clique repetido). */
class FakeClock {
  at = NOW;
  readonly now = () => this.at;
  advance(ms: number): void {
    this.at = new Date(this.at.getTime() + ms);
  }
}

/** Log em memória: guarda as linhas que iriam para o console. */
class FakeRefineLog {
  readonly entries: (AssistantLogEntry | AssistantFailureEntry)[] = [];
  readonly write = (entry: AssistantLogEntry | AssistantFailureEntry) => {
    this.entries.push(entry);
  };
}

function setup() {
  const clock = new FakeClock();
  const repository = new FakeAssistantRepository(clock.now);
  const toolkit = fakeToolkit();
  const log = new FakeRefineLog();
  const answers = new DeterministicAnswerService(
    toolkit,
    repository,
    clock.now,
    log.write,
  );
  const refiner = new RefineAnswerService(repository, answers, clock.now);
  const conversation = repository.seed({ userId: OWNER.id });
  return { clock, repository, toolkit, log, refiner, conversation };
}

type Setup = ReturnType<typeof setup>;

const modelStep = (): RunStepRecord => ({
  index: 0,
  kind: 'MODEL',
  tool: null,
  input: null,
  output: null,
  outcome: null,
  durationMs: 900,
  inputTokens: 1200,
  outputTokens: 80,
  cachedTokens: 0,
});

/** Resposta como o runner grava: execução, passo do modelo, passo da ferramenta e o cartão apontando para ele. */
async function seedAnswer(
  ctx: Setup,
  tool: string,
  input: Record<string, unknown>,
): Promise<{ messageId: number; card: AnswerCard; runId: number }> {
  const run = ctx.repository.seedRun({
    userId: OWNER.id,
    conversationId: ctx.conversation.id,
  });
  const outcome = await ctx.toolkit.run(tool, input, OWNER_CONTEXT);
  if (!outcome.ok || !outcome.card) throw new Error(`sem cartão: ${tool}`);
  const toolStep: RunStepRecord = {
    ...modelStep(),
    index: 1,
    kind: 'TOOL',
    tool,
    input,
    output: outcome.output,
    outcome: 'ok',
  };
  await ctx.repository.addSteps(run.id, [modelStep(), toolStep]);
  const card = answerCardOf(outcome.card, { runId: run.id, stepIndex: 1 });
  const messageId = ctx.repository.addMessage(
    ctx.conversation.id,
    'ASSISTANT',
    'Comentário do modelo sobre as últimas 4 semanas.',
    { cards: [card], runId: run.id },
  );
  return { messageId, card, runId: run.id };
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
  throw new Error('esperado recusa, mas o refino passou');
}

describe('RefineAnswerService', () => {
  it('"Novembro": mensagem nova só com o cartão de novembro, apontando a de origem', async () => {
    const ctx = setup();
    const origin = await seedAnswer(ctx, 'get_supply_consumption', CONSUMPTION);

    const message = await ctx.refiner.refine(OWNER, origin.messageId, {
      cardIndex: 0,
      optionId: 'mes-2026-11',
    });

    const [card] = message.cards;
    expect(card).toMatchObject({
      kind: 'supply_consumption',
      period: {
        from: '2026-11-01',
        to: '2026-11-30',
        label: 'novembro de 2026',
      },
      source: { stepIndex: 0 },
    });
    expect(message).toMatchObject({
      role: 'ASSISTANT',
      content: cardText(card),
      refineOf: origin.messageId,
      sources: [{ tool: 'get_supply_consumption' }],
    });
    const detail = await ctx.repository.findConversation(
      OWNER.id,
      ctx.conversation.id,
    );
    expect(detail?.messages.map((item) => item.id)).toEqual([
      origin.messageId,
      message.id,
    ]);
    expect(detail?.messages[0].cards).toEqual([origin.card]);
  });

  it('execução sem modelo gravada (custo 0, um passo) e fora da cota do dia', async () => {
    const ctx = setup();
    const origin = await seedAnswer(ctx, 'get_supply_consumption', CONSUMPTION);
    for (let index = 0; index < DAILY_QUESTION_LIMIT; index += 1) {
      ctx.repository.seedRun({ userId: OWNER.id, provider: 'anthropic' });
    }

    const message = await ctx.refiner.refine(OWNER, origin.messageId, {
      cardIndex: 0,
      optionId: 'esta_semana',
    });

    const run = ctx.repository.runs.find((item) => item.id === message.runId);
    expect(run).toMatchObject({
      provider: 'none',
      model: 'refine',
      status: 'COMPLETED',
      finished: { costMicroUsd: 0, stepCount: 1, inputTokens: 0 },
    });
    expect(ctx.repository.steps.get(run?.id ?? 0)).toMatchObject([
      { index: 0, kind: 'TOOL', tool: 'get_supply_consumption', outcome: 'ok' },
    ]);
    expect(ctx.log.entries).toMatchObject([
      {
        event: 'assistant_run',
        status: 'COMPLETED',
        tools: ['get_supply_consumption'],
      },
    ]);
  });

  it('outra resposta rodando: 429 ASSISTANT_BUSY', async () => {
    const ctx = setup();
    const origin = await seedAnswer(ctx, 'get_supply_consumption', CONSUMPTION);
    const startedAt = new Date(NOW.getTime() - 10_000);
    ctx.repository.seedRun({ userId: OWNER.id, status: 'RUNNING', startedAt });

    const rejected = await rejectionOf(
      ctx.refiner.refine(OWNER, origin.messageId, {
        cardIndex: 0,
        optionId: 'esta_semana',
      }),
    );

    expect(rejected.status).toBe(429);
  });

  it('opção que não está no cartão: 422 com o id recebido e os válidos', async () => {
    const ctx = setup();
    const origin = await seedAnswer(ctx, 'get_supply_consumption', CONSUMPTION);

    const rejected = await rejectionOf(
      ctx.refiner.refine(OWNER, origin.messageId, {
        cardIndex: 0,
        optionId: 'ontem',
      }),
    );

    expect(rejected.status).toBe(422);
    expect(rejected.message).toContain('"ontem"');
    expect(rejected.message).toContain(
      'esta_semana, ultimas_4_semanas, mes-2026-12, mes-2026-11, custom',
    );
  });

  it('cartão que não existe na mensagem: 422 com os índices válidos', async () => {
    const ctx = setup();
    const origin = await seedAnswer(ctx, 'get_supply_consumption', CONSUMPTION);

    const rejected = await rejectionOf(
      ctx.refiner.refine(OWNER, origin.messageId, {
        cardIndex: 2,
        optionId: 'esta_semana',
      }),
    );

    expect(rejected).toMatchObject({ status: 422 });
    expect(rejected.message).toContain('Cartão 2');
    expect(rejected.message).toContain('[0]');
  });

  it('mensagem de outro usuário ou que não existe: 404, e nada é gravado', async () => {
    const ctx = setup();
    const origin = await seedAnswer(ctx, 'get_supply_consumption', CONSUMPTION);
    const runsBefore = ctx.repository.runs.length;
    const click = { cardIndex: 0, optionId: 'esta_semana' };

    const others = await rejectionOf(
      ctx.refiner.refine(OTHER_ADMIN, origin.messageId, click),
    );
    const missing = await rejectionOf(ctx.refiner.refine(OWNER, 999, click));

    expect(others).toMatchObject({ status: 404 });
    expect(others.message).toContain(
      `Mensagem ${origin.messageId} não encontrada`,
    );
    expect(missing.message).toContain('Mensagem 999 não encontrada');
    expect(ctx.repository.runs).toHaveLength(runsBefore);
  });

  it('passo apagado (mais de 90 dias): 404 "consulta antiga; pergunte de novo", nunca 500', async () => {
    const ctx = setup();
    const origin = await seedAnswer(ctx, 'get_supply_consumption', CONSUMPTION);
    ctx.repository.steps.delete(origin.runId);

    const rejected = await rejectionOf(
      ctx.refiner.refine(OWNER, origin.messageId, {
        cardIndex: 0,
        optionId: 'esta_semana',
      }),
    );

    expect(rejected.status).toBe(404);
    expect(rejected.message).toContain('consulta antiga; pergunte de novo');
  });

  it('clique repetido em 10 s devolve a mesma mensagem; depois disso, refaz', async () => {
    const ctx = setup();
    const origin = await seedAnswer(ctx, 'get_supply_consumption', CONSUMPTION);
    const click = { cardIndex: 0, optionId: 'mes-2026-11' };

    const [first, twin] = await Promise.all([
      ctx.refiner.refine(OWNER, origin.messageId, click),
      ctx.refiner.refine(OWNER, origin.messageId, click),
    ]);
    ctx.clock.advance(9_000);
    const again = await ctx.refiner.refine(OWNER, origin.messageId, click);
    ctx.clock.advance(1_000);
    const later = await ctx.refiner.refine(OWNER, origin.messageId, click);

    expect(twin.id).toBe(first.id);
    expect(again.id).toBe(first.id);
    expect(later.id).not.toBe(first.id);
  });

  it('"Outro período…": usa as datas do corpo; sem elas, 422', async () => {
    const ctx = setup();
    const origin = await seedAnswer(ctx, 'get_supply_consumption', CONSUMPTION);
    const periodo = { de: '2026-11-05', ate: '2026-11-18' };

    const message = await ctx.refiner.refine(OWNER, origin.messageId, {
      cardIndex: 0,
      optionId: 'custom',
      periodo,
    });
    const rejected = await rejectionOf(
      ctx.refiner.refine(OWNER, origin.messageId, {
        cardIndex: 0,
        optionId: 'custom',
      }),
    );

    expect(message.cards[0]).toMatchObject({
      period: { from: '2026-11-05', to: '2026-11-18' },
    });
    expect(rejected.status).toBe(422);
    expect(rejected.message).toContain('periodo');
  });

  it('"Incluir Doce Cocada" refaz com os ids e o cartão novo oferece lembrar o apelido', async () => {
    const ctx = setup();
    const origin = await seedAnswer(ctx, 'get_product_sales', {
      busca: 'coca',
    });

    const message = await ctx.refiner.refine(OWNER, origin.messageId, {
      cardIndex: 0,
      optionId: 'include',
    });

    const [card] = message.cards;
    expect(
      card.kind === 'product_sales' && card.rows.map((row) => row.name),
    ).toContain('Doce Cocada');
    expect(card.options.map((option) => option.kind)).toContain(
      'remember_alias',
    );
  });

  it('insumo não achado: a sugestão refaz o estoque com aquele insumo e oferece lembrar', async () => {
    const ctx = setup();
    const origin = await seedAnswer(ctx, 'get_stock_status', {
      busca: 'queijo prato',
      filtro: 'todos',
    });
    expect(origin.card.kind).toBe('supply_not_found');

    const message = await ctx.refiner.refine(OWNER, origin.messageId, {
      cardIndex: 0,
      optionId: 'suggest-12',
    });

    expect(message.cards[0]).toMatchObject({
      kind: 'stock',
      rows: [{ supplyId: 12 }],
      options: [
        {
          kind: 'remember_alias',
          alias: 'queijo prato',
          itemKind: 'SUPPLY',
          itemIds: [12],
        },
      ],
    });
  });

  it('dia a dia: trocar o período mantém o recorte', async () => {
    const ctx = setup();
    const origin = await seedAnswer(ctx, 'get_sales_breakdown', { por: 'dia' });

    const message = await ctx.refiner.refine(OWNER, origin.messageId, {
      cardIndex: 0,
      optionId: 'mes-2026-11',
    });

    expect(message.cards[0]).toMatchObject({
      kind: 'daily_sales',
      period: { from: '2026-11-01', to: '2026-11-30' },
    });
  });

  it('"Lembrar que …" não é refino: 422 apontando a rota de apelidos', async () => {
    const ctx = setup();
    const origin = await seedAnswer(ctx, 'get_product_sales', {
      busca: 'coquinha',
      produtoIds: [1],
    });

    const rejected = await rejectionOf(
      ctx.refiner.refine(OWNER, origin.messageId, {
        cardIndex: 0,
        optionId: 'remember',
      }),
    );

    expect(rejected.status).toBe(422);
    expect(rejected.message).toContain('POST /assistant/aliases');
  });

  it('entrada refeita que a ferramenta recusa: 422 com a mensagem dela e execução FAILED', async () => {
    const ctx = setup();
    const origin = await seedAnswer(ctx, 'get_supply_consumption', CONSUMPTION);
    const stored = ctx.repository.steps.get(origin.runId) ?? [];
    stored[1] = { ...stored[1], input: { ...CONSUMPTION, insumoId: 99 } };

    const rejected = await rejectionOf(
      ctx.refiner.refine(OWNER, origin.messageId, {
        cardIndex: 0,
        optionId: 'esta_semana',
      }),
    );

    expect(rejected.status).toBe(422);
    expect(rejected.message).toContain('Insumo 99 não existe');
    expect(ctx.repository.runs.at(-1)).toMatchObject({
      provider: 'none',
      status: 'FAILED',
    });
  });
});
