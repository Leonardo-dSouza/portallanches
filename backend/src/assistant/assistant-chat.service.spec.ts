import { AskAssistantService } from './ask-assistant.service.js';
import { AssistantChatService } from './assistant-chat.service.js';
import type { ChatAnswer, ChatNotice } from './assistant.api.js';
import { AssistantConversationsService } from './assistant-conversations.service.js';
import { ERROR_MESSAGES } from './constants/assistant-instructions.js';
import { ModelError } from './contracts/assistant-model.js';
import { DeterministicAnswerService } from './deterministic-answer.service.js';
import { DAILY_QUESTION_LIMIT } from './domain/assistant-quota.js';
import { FakeAssistantRepository } from './persistence/assistant-fakes.fixture.js';
import { RefineAnswerService } from './refine-answer.service.js';
import { AssistantRunner, type RunResult } from './runtime/assistant-runner.js';
import {
  FakeAssistantModel,
  type ScriptedStep,
} from './runtime/fake-assistant-model.fixture.js';
import type { AssistantToolkit } from './toolkit/assistant-toolkit.js';
import { fakeToolkit } from './toolkit/toolkit-fakes.fixture.js';
import { OWNER, PAO } from './tools/tool-fakes.fixture.js';

const NOW = new Date('2026-12-16T22:00:00.000Z');
const STRANGER = { id: 3, name: 'outro admin', role: 'ADMIN' as const };
const ask = 'quanto pão gastei?';
const CONSUMPTION: ScriptedStep[] = [
  {
    calls: [
      {
        name: 'get_supply_consumption',
        input: { insumoId: PAO, periodo: { preset: 'ultimas_4_semanas' } },
      },
    ],
  },
  { deltas: ['O consumo de **pão** está na tabela.'] },
];

/** Toolkit cuja leitura cai (o banco fora). */
function brokenToolkit(): AssistantToolkit {
  const toolkit = fakeToolkit();
  toolkit.run = (name) =>
    Promise.resolve({
      ok: false,
      cause: 'unavailable',
      name,
      label: 'Consumo',
      error: 'caiu',
    });
  return toolkit;
}

/** Runner que termina sem resposta e sem código (a conexão foi abortada). */
class SilentRunner extends AssistantRunner {
  override run(): Promise<RunResult> {
    const trace = { steps: [], toolCalls: [], usages: [] };
    return Promise.resolve({
      status: 'FAILED',
      code: null,
      detail: 'aborted',
      trace,
    });
  }
}

type Options = {
  script?: ScriptedStep[];
  runner?: AssistantRunner | null;
  refineToolkit?: AssistantToolkit;
};

function setup(options: Options = {}) {
  const now = () => NOW;
  const repository = new FakeAssistantRepository(now);
  const model = new FakeAssistantModel([...(options.script ?? CONSUMPTION)]);
  const runner =
    options.runner === undefined
      ? new AssistantRunner(model, fakeToolkit())
      : options.runner;
  const log = () => undefined;
  const refineToolkit = options.refineToolkit ?? fakeToolkit();
  const answers = new DeterministicAnswerService(
    refineToolkit,
    repository,
    now,
    log,
  );
  const chat = new AssistantChatService(
    new AssistantConversationsService(repository, now),
    new AskAssistantService(runner, repository, now, 'America/Sao_Paulo', log),
    new RefineAnswerService(repository, answers, now),
    repository,
    now,
  );
  return { chat, repository };
}

function answerOf(reply: ChatAnswer | ChatNotice): ChatAnswer {
  if (reply.kind === 'answer') return reply;
  throw new Error(`esperado resposta, veio aviso: ${reply.text}`);
}

const notice = (text: string) => ({ kind: 'notice', text });

describe('AssistantChatService.ask', () => {
  it('responde só com a frase, sem negrito; o cartão fica atrás de "Ver detalhes"', async () => {
    const { chat, repository } = setup();

    const answer = answerOf(await chat.ask(OWNER, ask));

    expect(answer.sentence).toBe('O consumo de pão está na tabela.');
    expect(answer.cardTexts).toEqual([]);
    expect(answer.menu.map((entry) => entry.label)).toEqual([
      'Ver detalhes',
      'Esta semana',
      'Dezembro',
      'Novembro',
    ]);
    const [conversation] = await repository.listConversations(OWNER.id);
    expect(conversation).toMatchObject({ channel: 'WHATSAPP', title: ask });
  });

  it('desligado, ocupado ou no limite do dia: o aviso de cada código', async () => {
    const off = setup({ runner: null });
    const busy = setup();
    busy.repository.seedRun({ userId: OWNER.id, status: 'RUNNING' });
    const full = setup();
    for (let index = 0; index < DAILY_QUESTION_LIMIT; index++) {
      full.repository.seedRun({ userId: OWNER.id });
    }

    expect(await off.chat.ask(OWNER, ask)).toEqual(
      notice(ERROR_MESSAGES.ASSISTANT_DISABLED),
    );
    expect(await busy.chat.ask(OWNER, ask)).toEqual(
      notice(ERROR_MESSAGES.ASSISTANT_BUSY),
    );
    expect(await full.chat.ask(OWNER, ask)).toEqual(
      notice(ERROR_MESSAGES.ASSISTANT_DAILY_LIMIT),
    );
  });

  it('pergunta de 1001 caracteres: pede uma mais curta', async () => {
    expect(await setup().chat.ask(OWNER, 'a'.repeat(1001))).toEqual(
      notice('Pergunta longa demais: mande em até 1000 caracteres.'),
    );
  });

  it('provedor sem crédito: o aviso do código', async () => {
    const script = [{ fails: new ModelError('PROVIDER_NO_CREDIT', 'x') }];

    expect(await setup({ script }).chat.ask(OWNER, ask)).toEqual(
      notice(ERROR_MESSAGES.PROVIDER_NO_CREDIT),
    );
  });

  it('terminou sem resposta e sem erro: aviso de serviço fora', async () => {
    const runner = new SilentRunner(new FakeAssistantModel([]), fakeToolkit());

    expect(await setup({ runner }).chat.ask(OWNER, ask)).toEqual(
      notice(ERROR_MESSAGES.PROVIDER_UNAVAILABLE),
    );
  });

  it('erro que não é recusa sobe para quem chamou', async () => {
    const { chat, repository } = setup();
    repository.findRecentConversation = () =>
      Promise.reject(new TypeError('banco fora'));

    await expect(chat.ask(OWNER, ask)).rejects.toThrow(TypeError);
  });
});

describe('AssistantChatService.choose', () => {
  async function asked(options: Options = {}) {
    const context = setup(options);
    const answer = answerOf(await context.chat.ask(OWNER, ask));
    return { ...context, answer };
  }

  it('"Ver detalhes" mostra o cartão gravado: sem modelo, sem consulta e com o mesmo menu valendo', async () => {
    const { chat, repository, answer } = await asked();

    const details = answerOf(
      await chat.choose(OWNER, answer.messageId, answer.menu[0]),
    );

    expect(details).toMatchObject({
      messageId: answer.messageId,
      sentence: null,
      menu: [],
    });
    expect(details.cardTexts[0]).toContain('Consumo · últimas 4 semanas');
    expect(repository.runs).toHaveLength(1);
    expect(await chat.menuOf(OWNER, answer.messageId)).toEqual(answer.menu);
  });

  it('"Ver detalhes" de resposta apagada: consulta antiga', async () => {
    const { chat, answer } = await asked();

    expect(await chat.choose(OWNER, 999, answer.menu[0])).toEqual(
      notice('Consulta antiga: pergunte de novo.'),
    );
  });

  it('refaz a consulta sem o modelo: só o cartão, com menu novo e sem "Ver detalhes"', async () => {
    const { chat, repository, answer } = await asked();

    const redone = answerOf(
      await chat.choose(OWNER, answer.messageId, answer.menu[1]),
    );

    expect(redone.sentence).toBeNull();
    expect(redone.cardTexts[0]).toContain('Consumo · 14/12 a 16/12');
    expect(redone.menu[0].label).toBe('Últimas 4 semanas');
    expect(repository.runs.map((run) => run.provider)).toEqual([
      'fake',
      'none',
    ]);
  });

  it('passo de origem já apagado: consulta antiga', async () => {
    const { chat, repository, answer } = await asked();
    repository.steps.clear();

    expect(await chat.choose(OWNER, answer.messageId, answer.menu[1])).toEqual(
      notice('Consulta antiga: pergunte de novo.'),
    );
  });

  it('leitura caída ou opção recusada: tente de novo', async () => {
    const broken = await asked({ refineToolkit: brokenToolkit() });
    const { chat, answer } = broken;
    const unknown = { ...answer.menu[1], optionId: 'nao-existe' };
    const expected = notice(
      'Não consegui consultar agora. Tente de novo em instantes.',
    );

    expect(await chat.choose(OWNER, answer.messageId, answer.menu[1])).toEqual(
      expected,
    );
    expect(await chat.choose(OWNER, answer.messageId, unknown)).toEqual(
      expected,
    );
  });

  it('aba respondendo: o aviso de ocupado', async () => {
    const { chat, repository, answer } = await asked();
    repository.seedRun({ userId: OWNER.id, status: 'RUNNING' });

    expect(await chat.choose(OWNER, answer.messageId, answer.menu[1])).toEqual(
      notice(ERROR_MESSAGES.ASSISTANT_BUSY),
    );
  });
});

describe('AssistantChatService.menuOf', () => {
  it('nulo para resposta apagada ou alheia; vazio para resposta sem opções', async () => {
    const { chat, repository } = setup();
    const answer = answerOf(await chat.ask(OWNER, ask));
    const conversation = repository.seed({ userId: OWNER.id });
    const plain = repository.addMessage(conversation.id, 'ASSISTANT', 'Oi.');

    expect(await chat.menuOf(OWNER, answer.messageId)).toEqual(answer.menu);
    expect(await chat.menuOf(OWNER, plain)).toEqual([]);
    expect(await chat.menuOf(OWNER, 999)).toBeNull();
    expect(await chat.menuOf(STRANGER, answer.messageId)).toBeNull();
  });
});

describe('AssistantChatService.recover', () => {
  it('fecha a execução interrompida: a pergunta seguinte não recebe "ocupado"', async () => {
    const { chat, repository } = setup();
    repository.seedRun({ userId: OWNER.id, status: 'RUNNING' });

    await chat.recover();

    expect(repository.runs[0].status).toBe('FAILED');
    expect((await chat.ask(OWNER, ask)).kind).toBe('answer');
  });

  it('apaga as conversas de todos paradas há mais de 90 dias', async () => {
    const { chat, repository } = setup();
    const old = new Date('2026-09-01T00:00:00.000Z');
    repository.seed({ userId: OWNER.id, lastMessageAt: old });
    repository.seed({ userId: STRANGER.id, lastMessageAt: old });
    const recent = repository.seed({ userId: STRANGER.id });

    await chat.recover();

    expect(repository.conversationIds()).toEqual([recent.id]);
  });
});
