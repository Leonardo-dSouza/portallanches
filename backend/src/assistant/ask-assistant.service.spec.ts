import type { HttpException } from '@nestjs/common';
import type { FinishedRun } from './contracts/assistant-run.js';
import type { AssistantStreamEvent } from './contracts/stream-events.js';
import { ModelError } from './contracts/assistant-model.js';
import { AskAssistantService } from './ask-assistant.service.js';
import type {
  AssistantFailureEntry,
  AssistantLogEntry,
} from './assistant-log.js';
import { FakeAssistantRepository } from './persistence/assistant-fakes.fixture.js';
import { AssistantRunner } from './runtime/assistant-runner.js';
import {
  FakeAssistantModel,
  type ScriptedStep,
} from './runtime/fake-assistant-model.fixture.js';
import { fakeToolkit } from './toolkit/toolkit-fakes.fixture.js';
import { OWNER, PAO } from './tools/tool-fakes.fixture.js';
import type { AnswerCard } from './contracts/answer-parts.js';
import { PRODUCT_SALES_CARD } from './domain/answer-cards.fixture.js';

const SALES_CARD: AnswerCard = {
  ...PRODUCT_SALES_CARD,
  v: 1,
  options: [],
  source: null,
};

// Quarta 16/12/2026, 19h em Brasília.
const NOW = new Date('2026-12-16T22:00:00.000Z');
const QUESTION = 'quanto tenho de fiado em aberto?';

const FIADO_SCRIPT: ScriptedStep[] = [
  { calls: [{ name: 'get_fiado_totals', input: {} }] },
  { deltas: ['São 2 clientes, ', 'R$ 200,00 no total.'] },
];

/** Log em memória: guarda as linhas que iriam para o console. */
class FakeAssistantLog {
  readonly entries: (AssistantLogEntry | AssistantFailureEntry)[] = [];
  readonly write = (entry: AssistantLogEntry | AssistantFailureEntry) => {
    this.entries.push(entry);
  };
}

/** Banco que cai ao fechar o registro (depois de gravar a resposta). */
class FailingFinishRepository extends FakeAssistantRepository {
  async finishRun(_runId: number, _finished: FinishedRun): Promise<void> {
    throw new TypeError('conexão com o banco caiu');
  }
}

type Setup = {
  script?: ScriptedStep[];
  disabled?: boolean;
  repository?: FakeAssistantRepository;
};

function setup(options: Setup = {}) {
  const repository =
    options.repository ?? new FakeAssistantRepository(() => NOW);
  const model = new FakeAssistantModel(options.script ?? FIADO_SCRIPT);
  const runner = options.disabled
    ? null
    : new AssistantRunner(model, fakeToolkit());
  const log = new FakeAssistantLog();
  const asker = new AskAssistantService(
    runner,
    repository,
    () => NOW,
    'America/Sao_Paulo',
    log.write,
  );
  const conversation = repository.seed({ userId: OWNER.id });
  return { asker, repository, model, log, conversationId: conversation.id };
}

async function ask(
  setupResult: ReturnType<typeof setup>,
  abort = new AbortController(),
) {
  const { asker, conversationId } = setupResult;
  const events: AssistantStreamEvent[] = [];
  const prepared = await asker.prepare(OWNER, conversationId, {
    text: QUESTION,
  });
  const emit = (event: AssistantStreamEvent) => events.push(event);
  await asker.answer(prepared, { signal: abort.signal, emit });
  return { prepared, events };
}

async function lastMessage(setupResult: ReturnType<typeof setup>) {
  const conversation = await setupResult.repository.findConversation(
    OWNER.id,
    setupResult.conversationId,
  );
  return conversation?.messages.at(-1);
}

async function rejectionOf(promise: Promise<unknown>) {
  const error = (await promise.then(
    () => null,
    (caught: unknown) => caught,
  )) as HttpException | null;
  if (!error) throw new Error('esperado uma recusa, veio sucesso');
  const body = error.getResponse() as { code?: string };
  return { status: error.getStatus(), code: body.code };
}

describe('AskAssistantService.prepare', () => {
  it('sem chave: 503 ASSISTANT_DISABLED antes de olhar o corpo', async () => {
    const { asker, conversationId } = setup({ disabled: true });

    const rejection = await rejectionOf(
      asker.prepare(OWNER, conversationId, {}),
    );

    expect(rejection).toEqual({ status: 503, code: 'ASSISTANT_DISABLED' });
  });

  it('corpo sem texto: 400 e nada gravado', async () => {
    const { asker, repository, conversationId } = setup();

    const rejection = await rejectionOf(
      asker.prepare(OWNER, conversationId, { text: '   ' }),
    );

    expect(rejection.status).toBe(400);
    expect(repository.runs).toEqual([]);
  });

  it('conversa de outro usuário: 404', async () => {
    const { asker, repository } = setup();
    const others = repository.seed({ userId: 99 });

    const rejection = await rejectionOf(
      asker.prepare(OWNER, others.id, { text: QUESTION }),
    );

    expect(rejection.status).toBe(404);
  });

  it('outra resposta rodando há menos de 2 min: 429 ASSISTANT_BUSY', async () => {
    const repository = new FakeAssistantRepository(() => NOW);
    const startedAt = new Date(NOW.getTime() - 30_000);
    repository.seedRun({ userId: OWNER.id, status: 'RUNNING', startedAt });
    const { asker, conversationId } = setup({ repository });

    const rejection = await rejectionOf(
      asker.prepare(OWNER, conversationId, { text: QUESTION }),
    );

    expect(rejection).toEqual({ status: 429, code: 'ASSISTANT_BUSY' });
  });

  it('60 execuções hoje: 429 ASSISTANT_DAILY_LIMIT', async () => {
    const repository = new FakeAssistantRepository(() => NOW);
    for (let index = 0; index < 60; index += 1) {
      repository.seedRun({ userId: OWNER.id, status: 'FAILED' });
    }
    const { asker, conversationId } = setup({ repository });

    const rejection = await rejectionOf(
      asker.prepare(OWNER, conversationId, { text: QUESTION }),
    );

    expect(rejection).toEqual({ status: 429, code: 'ASSISTANT_DAILY_LIMIT' });
  });

  it('duas perguntas ao mesmo tempo: a segunda recebe ASSISTANT_BUSY e não grava pergunta', async () => {
    const { asker, repository, conversationId } = setup();
    const body = { text: QUESTION };

    const results = await Promise.allSettled([
      asker.prepare(OWNER, conversationId, body),
      asker.prepare(OWNER, conversationId, body),
    ]);

    expect(results.map((result) => result.status)).toEqual([
      'fulfilled',
      'rejected',
    ]);
    const rejected = results[1] as PromiseRejectedResult;
    expect(await rejectionOf(Promise.reject(rejected.reason))).toEqual({
      status: 429,
      code: 'ASSISTANT_BUSY',
    });
    expect(repository.runs).toHaveLength(1);
    const conversation = await repository.findConversation(
      OWNER.id,
      conversationId,
    );
    expect(conversation?.messages).toHaveLength(1);
  });

  it('grava a pergunta, dá o título e abre a execução; a janela termina na pergunta', async () => {
    const context = setup();
    const { repository, conversationId } = context;
    repository.addMessage(conversationId, 'USER', 'oi');
    repository.addMessage(conversationId, 'ASSISTANT', 'Olá!');

    const prepared = await context.asker.prepare(OWNER, conversationId, {
      text: `  ${QUESTION}\n`,
    });

    const conversation = await repository.findConversation(
      OWNER.id,
      conversationId,
    );
    expect(conversation?.title).toBe(QUESTION);
    expect(conversation?.messages.map((message) => message.content)).toEqual([
      'oi',
      'Olá!',
      QUESTION,
    ]);
    expect(repository.runs).toMatchObject([
      { id: prepared.runId, status: 'RUNNING', provider: 'fake' },
    ]);
    expect(prepared.messages.map((message) => message.content)).toEqual([
      'oi',
      'Olá!',
      QUESTION,
    ]);
  });
});

describe('AskAssistantService.answer', () => {
  it('resposta completa: grava, fecha o registro e só então manda done com o id', async () => {
    const context = setup();

    const { prepared, events } = await ask(context);

    const done = events.at(-1);
    const conversation = await context.repository.findConversation(
      OWNER.id,
      context.conversationId,
    );
    const answer = conversation?.messages.at(-1);
    expect(done).toEqual({
      type: 'done',
      messageId: answer?.id,
      sources: [{ tool: 'get_fiado_totals', label: 'Fiado em aberto' }],
      unverified: [],
    });
    expect(answer).toMatchObject({ runId: prepared.runId, unverified: [] });
    expect(answer?.content).toBe('São 2 clientes, R$ 200,00 no total.');
    const run = context.repository.runs.find(
      (item) => item.id === prepared.runId,
    );
    expect(run?.finished).toMatchObject({
      status: 'COMPLETED',
      stepCount: 2,
      errorCode: null,
      toolCalls: [{ name: 'get_fiado_totals', input: {}, outcome: 'ok' }],
    });
  });

  it('R$ inventado: a resposta fica, o valor vai marcado no done e na mensagem', async () => {
    const context = setup({
      script: [{ deltas: ['Somando dá R$ 7.183,50.'] }],
    });

    const { events } = await ask(context);

    expect(events.map((event) => event.type)).not.toContain('replace');
    expect(events.at(-1)).toMatchObject({
      type: 'done',
      unverified: ['R$ 7.183,50'],
    });
    const answer = await lastMessage(context);
    expect(answer).toMatchObject({
      content: 'Somando dá R$ 7.183,50.',
      unverified: ['R$ 7.183,50'],
    });
    expect(context.repository.runs[0].finished).toMatchObject({
      status: 'COMPLETED',
      unverifiedCount: 1,
    });
  });

  it('valor que só existe numa resposta anterior do modelo continua marcado', async () => {
    const context = setup({ script: [{ deltas: ['Como disse, R$ 999,00.'] }] });
    context.repository.addMessage(context.conversationId, 'USER', 'oi');
    context.repository.addMessage(
      context.conversationId,
      'ASSISTANT',
      'Você tem R$ 999,00.',
    );

    const { events } = await ask(context);

    expect(events.at(-1)).toMatchObject({ unverified: ['R$ 999,00'] });
  });

  it('valor de um cartão gravado na conversa vale como fonte', async () => {
    const context = setup({ script: [{ deltas: ['Foram R$ 282,00.'] }] });
    context.repository.addMessage(context.conversationId, 'USER', 'cocas?');
    context.repository.addMessage(
      context.conversationId,
      'ASSISTANT',
      'Aqui.',
      {
        cards: [SALES_CARD],
      },
    );

    const { events } = await ask(context);

    expect(events.at(-1)).toMatchObject({ unverified: [] });
  });

  it('cartão da ferramenta: evento, mensagem gravada com ele e passos antes do done', async () => {
    const context = setup({
      script: [
        {
          calls: [
            {
              name: 'forecast_supply_order',
              input: { insumoId: PAO, dias: ['sexta'] },
            },
          ],
        },
        { deltas: ['Peça 16.'] },
      ],
    });

    const { prepared, events } = await ask(context);

    const card = events.find((event) => event.type === 'card');
    expect(card).toMatchObject({
      card: {
        kind: 'forecast',
        v: 1,
        source: { runId: prepared.runId, stepIndex: 1 },
      },
    });
    const answer = await lastMessage(context);
    expect(answer?.cards).toMatchObject([{ kind: 'forecast', v: 1 }]);
    const steps = context.repository.steps.get(prepared.runId) ?? [];
    expect(steps.map((step) => step.kind)).toEqual(['MODEL', 'TOOL', 'MODEL']);
    expect(steps[1]).toMatchObject({
      tool: 'forecast_supply_order',
      output: { found: true, rows: [{ toOrder: expect.any(Number) }] },
    });
  });

  it('provedor sem crédito: error com o código, registro FAILED e nenhuma resposta gravada', async () => {
    const fails = new ModelError('PROVIDER_NO_CREDIT', '402 billing_error');
    const context = setup({ script: [{ fails }] });

    const { events } = await ask(context);

    expect(events.at(-1)).toMatchObject({
      type: 'error',
      code: 'PROVIDER_NO_CREDIT',
    });
    expect(context.repository.runs[0].finished).toMatchObject({
      status: 'FAILED',
      errorCode: 'PROVIDER_NO_CREDIT',
    });
    const conversation = await context.repository.findConversation(
      OWNER.id,
      context.conversationId,
    );
    expect(conversation?.messages.map((message) => message.role)).toEqual([
      'USER',
    ]);
    expect(context.log.entries[0]).toMatchObject({
      errorCode: 'PROVIDER_NO_CREDIT',
      detail: '402 billing_error',
    });
  });

  it('aba fechou no meio: nenhum evento final e registro FAILED sem código', async () => {
    const context = setup({ script: [{ hangs: true }] });
    const abort = new AbortController();
    setTimeout(() => abort.abort(), 5);

    const { events } = await ask(context, abort);

    expect(events).toEqual([]);
    expect(context.repository.runs[0].finished).toMatchObject({
      status: 'FAILED',
      errorCode: null,
    });
  });

  it('banco cai ao fechar: error genérico, sem done, e linha de falha só com o nome do erro', async () => {
    const repository = new FailingFinishRepository(() => NOW);
    const context = setup({ repository });

    const { prepared, events } = await ask(context);

    expect(events.map((event) => event.type)).not.toContain('done');
    expect(events.at(-1)).toMatchObject({
      type: 'error',
      code: 'PROVIDER_UNAVAILABLE',
    });
    expect(context.log.entries).toEqual([
      {
        event: 'assistant_run_failed',
        runId: prepared.runId,
        userId: OWNER.id,
        error: 'TypeError',
      },
    ]);
  });

  it('a linha de log não leva pergunta, resposta, entrada nem resultado de ferramenta', async () => {
    const script: ScriptedStep[] = [
      {
        calls: [
          {
            name: 'get_stock_status',
            input: { filtro: 'todos', busca: 'pão' },
          },
        ],
      },
      { deltas: ['Achei o Pão de hambúrguer.'] },
    ];
    const context = setup({ script });

    await ask(context);

    const line = JSON.stringify(context.log.entries);
    expect(context.log.entries).toHaveLength(1);
    expect(context.log.entries[0]).toMatchObject({
      event: 'assistant_run',
      status: 'COMPLETED',
      tools: ['get_stock_status'],
    });
    for (const secret of [QUESTION, 'Achei', 'busca', 'hambúrguer']) {
      expect(line).not.toContain(secret);
    }
  });
});
