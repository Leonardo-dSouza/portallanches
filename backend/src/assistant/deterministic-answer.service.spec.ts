import { HttpException } from '@nestjs/common';
import { z } from 'zod';
import type {
  AssistantFailureEntry,
  AssistantLogEntry,
} from './assistant-log.js';
import type { AssistantTool } from './contracts/assistant-tool.js';
import type { SavedAnswer } from './contracts/conversation.js';
import {
  DeterministicAnswerService,
  NOTHING_TO_SHOW,
} from './deterministic-answer.service.js';
import { FakeAssistantRepository } from './persistence/assistant-fakes.fixture.js';
import { AssistantToolkit } from './toolkit/assistant-toolkit.js';
import { bindTool } from './toolkit/bound-tool.js';
import { fakeToolkit } from './toolkit/toolkit-fakes.fixture.js';
import { OWNER, PAO } from './tools/tool-fakes.fixture.js';

const NOW = new Date('2026-12-16T22:00:00.000Z');
const SHORTCUT = {
  tool: 'get_stock_status',
  input: { filtro: 'todos', busca: 'pão' },
  question: 'Estoque do pão',
  refineOf: null,
  model: 'shortcut' as const,
};

/** Log em memória: guarda as linhas que iriam para o console. */
class FakeDeterministicLog {
  readonly entries: (AssistantLogEntry | AssistantFailureEntry)[] = [];
  readonly write = (entry: AssistantLogEntry | AssistantFailureEntry) => {
    this.entries.push(entry);
  };
}

/** Banco que cai ao gravar a resposta. */
class FailingAnswerRepository extends FakeAssistantRepository {
  async addAnswer(
    _conversationId: number,
    _answer: SavedAnswer & { at: Date },
  ): Promise<number> {
    throw new TypeError('conexão com o banco caiu');
  }
}

/** Ferramenta cuja leitura cai (erro que não é nosso: vira o aviso genérico). */
class FakeUnreachableTool implements AssistantTool<
  Record<string, never>,
  { ok: true }
> {
  readonly name = 'fake_unreachable';

  async handle(): Promise<{ ok: true }> {
    throw new TypeError('ECONNREFUSED 127.0.0.1:5432');
  }
}

const unreachableToolkit = () =>
  new AssistantToolkit([
    bindTool({
      tool: new FakeUnreachableTool(),
      description: 'cai',
      label: 'Cai',
      input: z.strictObject({}),
      output: z.strictObject({ ok: z.literal(true) }),
    }),
  ]);

function setup(
  repository = new FakeAssistantRepository(() => NOW),
  toolkit = fakeToolkit(),
) {
  const log = new FakeDeterministicLog();
  const answers = new DeterministicAnswerService(
    toolkit,
    repository,
    () => NOW,
    log.write,
  );
  const conversationId = repository.seed({ userId: OWNER.id }).id;
  return { answers, repository, log, conversationId };
}

async function statusOf(pending: Promise<unknown>): Promise<number> {
  try {
    await pending;
  } catch (error) {
    if (error instanceof HttpException) return error.getStatus();
    throw error;
  }
  throw new Error('esperado recusa, mas passou');
}

describe('DeterministicAnswerService', () => {
  it('pergunta salva: grava o rótulo como pergunta do dono e a resposta com o cartão', async () => {
    const { answers, repository, conversationId } = setup();

    const message = await answers.answer(OWNER, {
      conversationId,
      ...SHORTCUT,
    });

    const detail = await repository.findConversation(OWNER.id, conversationId);
    expect(detail?.title).toBe('Estoque do pão');
    expect(detail?.messages.map((item) => [item.role, item.content])).toEqual([
      ['USER', 'Estoque do pão'],
      ['ASSISTANT', message.content],
    ]);
    expect(message.cards).toMatchObject([
      { kind: 'stock', v: 1, source: { runId: message.runId, stepIndex: 0 } },
    ]);
    expect(repository.runs[0]).toMatchObject({
      provider: 'none',
      model: 'shortcut',
    });
  });

  it('ferramenta sem cartão: o conteúdo é o aviso fixo, nunca vazio', async () => {
    const { answers, conversationId } = setup();

    const message = await answers.answer(OWNER, {
      ...SHORTCUT,
      conversationId,
      tool: 'get_fiado_totals',
      input: {},
    });

    expect(message.cards).toEqual([]);
    expect(message.content).toBe(NOTHING_TO_SHOW);
  });

  it('leitura que cai: 503, execução FAILED com o passo de erro e linha de log', async () => {
    const { answers, repository, log, conversationId } = setup(
      undefined,
      unreachableToolkit(),
    );
    const request = {
      ...SHORTCUT,
      conversationId,
      tool: 'fake_unreachable',
      input: {},
    };

    const status = await statusOf(answers.answer(OWNER, request));

    expect(status).toBe(503);
    expect(repository.runs[0]).toMatchObject({
      status: 'FAILED',
      finished: { stepCount: 1, toolCalls: [{ outcome: 'error' }] },
    });
    expect(repository.steps.get(repository.runs[0].id)).toMatchObject([
      { kind: 'TOOL', outcome: 'error' },
    ]);
    expect(log.entries).toMatchObject([
      { event: 'assistant_run', status: 'FAILED', detail: 'unavailable' },
    ]);
  });

  it('pergunta salva cuja leitura cai: a pergunta não fica gravada sem resposta', async () => {
    const { answers, repository, conversationId } = setup(
      undefined,
      unreachableToolkit(),
    );
    const request = {
      ...SHORTCUT,
      conversationId,
      tool: 'fake_unreachable',
      input: {},
    };

    await statusOf(answers.answer(OWNER, request));

    const detail = await repository.findConversation(OWNER.id, conversationId);
    expect(detail?.messages).toEqual([]);
  });

  it('banco cai ao gravar a resposta: a linha de falha sai (só o nome do erro) e o erro sobe', async () => {
    const repository = new FailingAnswerRepository(() => NOW);
    const { answers, log, conversationId } = setup(repository);

    await expect(
      answers.answer(OWNER, {
        ...SHORTCUT,
        conversationId,
        input: { filtro: 'todos', busca: 'pão' },
      }),
    ).rejects.toThrow('conexão com o banco caiu');

    expect(log.entries).toEqual([
      {
        event: 'assistant_run_failed',
        runId: repository.runs[0].id,
        userId: OWNER.id,
        error: 'TypeError',
      },
    ]);
  });

  it('insumo pelo id: a entrada gravada no passo é a que rodou', async () => {
    const { answers, repository, conversationId } = setup();
    const input = { filtro: 'todos', insumoId: PAO };

    const message = await answers.answer(OWNER, {
      ...SHORTCUT,
      conversationId,
      input,
    });

    expect(repository.steps.get(message.runId ?? 0)).toMatchObject([
      { index: 0, tool: 'get_stock_status', input },
    ]);
  });
});
