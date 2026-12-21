import type { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AuthGuard } from '../auth/auth.guard.js';
import { AuthService } from '../auth/auth.service.js';
import type { SessionUser } from '../auth/session-user.js';
import { BUSINESS_TIMEZONE, CLOCK } from '../common/clock.js';
import {
  ASSISTANT_RUNNER,
  AskAssistantService,
} from './ask-assistant.service.js';
import { ASSISTANT_LOG } from './assistant-log.js';
import { AssistantConversationsService } from './assistant-conversations.service.js';
import { AssistantController } from './assistant.controller.js';
import { DeterministicAnswerService } from './deterministic-answer.service.js';
import { RefineAnswerService } from './refine-answer.service.js';
import { ItemAliasesService } from './item-aliases.service.js';
import { ALIAS_REPOSITORY } from './persistence/alias-repository.js';
import { FakeAliasRepository } from './persistence/learning-fakes.fixture.js';
import { PrismaProductLinesSource } from './persistence/prisma-product-lines.source.js';
import { PrismaSupplyCatalogSource } from './persistence/prisma-supply-catalog.source.js';
import { FakeProductRecords } from './tools/product-fakes.fixture.js';
import { FakeSupplyCatalog } from './tools/supply-fakes.fixture.js';
import { AssistantToolkit } from './toolkit/assistant-toolkit.js';
import { FakeAssistantRepository } from './persistence/assistant-fakes.fixture.js';
import { ASSISTANT_REPOSITORY } from './persistence/assistant-repository.js';
import {
  ASSISTANT_MODEL_SETTINGS,
  readModelSettings,
  type AssistantModelSettings,
} from './runtime/anthropic/model-registry.js';
import { AssistantRunner } from './runtime/assistant-runner.js';
import {
  FakeAssistantModel,
  type ScriptedStep,
} from './runtime/fake-assistant-model.fixture.js';
import { fakeToolkit } from './toolkit/toolkit-fakes.fixture.js';
import { answerCardOf } from './domain/answer-card.js';
import { OWNER_CONTEXT, PAO } from './tools/tool-fakes.fixture.js';

const SESSIONS: Record<string, SessionUser> = {
  admin: { id: 1, name: 'dono', role: 'ADMIN' },
  outro: { id: 3, name: 'outro admin', role: 'ADMIN' },
  caixa: { id: 2, name: 'caixa', role: 'CAIXA' },
};

/** Sessões de mentira: o token é o apelido da sessão. */
class FakeSessionAuth {
  authenticate(token: string): SessionUser | undefined {
    return SESSIONS[token];
  }
}

const NOW = new Date('2026-12-11T22:00:00.000Z');

const FIADO_SCRIPT: ScriptedStep[] = [
  { calls: [{ name: 'get_fiado_totals', input: {} }] },
  { deltas: ['São 2 clientes, ', 'R$ 200,00 no total.'] },
];

/** Runner de verdade sobre o modelo de roteiro e as 11 ferramentas com fakes. */
const scriptedRunner = (script: ScriptedStep[] = FIADO_SCRIPT) =>
  new AssistantRunner(new FakeAssistantModel(script), fakeToolkit());

/** Resposta com o cartão do consumo do pão, como o runner grava (execução, passo e cartão ligado a ele). */
async function seedConsumptionAnswer(
  repository: FakeAssistantRepository,
  conversationId: number,
): Promise<number> {
  const input = { insumoId: PAO, periodo: { preset: 'ultimas_4_semanas' } };
  const outcome = await fakeToolkit().run(
    'get_supply_consumption',
    input,
    OWNER_CONTEXT,
  );
  if (!outcome.ok || !outcome.card) throw new Error('consumo sem cartão');
  const run = repository.seedRun({ userId: 0, conversationId });
  await repository.addSteps(run.id, [
    {
      index: 0,
      kind: 'TOOL',
      tool: 'get_supply_consumption',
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
  return repository.addMessage(conversationId, 'ASSISTANT', 'consumo', {
    cards: [card],
  });
}

type AppOptions = {
  settings?: AssistantModelSettings;
  repository?: FakeAssistantRepository;
  runner?: AssistantRunner | null;
  aliases?: FakeAliasRepository;
};

async function startApp(options: AppOptions = {}): Promise<INestApplication> {
  const settings = options.settings ?? readModelSettings({});
  const repository =
    options.repository ?? new FakeAssistantRepository(() => NOW);
  const aliases = options.aliases ?? new FakeAliasRepository(() => NOW);
  // Só o controller e o que ele usa: o AssistantModule inteiro puxa os módulos das telas (e o Prisma).
  const moduleRef = await Test.createTestingModule({
    controllers: [AssistantController],
    providers: [
      AssistantConversationsService,
      AskAssistantService,
      DeterministicAnswerService,
      RefineAnswerService,
      ItemAliasesService,
      { provide: ALIAS_REPOSITORY, useValue: aliases },
      {
        provide: PrismaProductLinesSource,
        useValue: new FakeProductRecords({ aliases }),
      },
      {
        provide: PrismaSupplyCatalogSource,
        useValue: new FakeSupplyCatalog(undefined, aliases),
      },
      { provide: AssistantToolkit, useValue: fakeToolkit({ aliases }) },
      { provide: ASSISTANT_RUNNER, useValue: options.runner ?? null },
      { provide: ASSISTANT_LOG, useValue: () => undefined },
      { provide: BUSINESS_TIMEZONE, useValue: 'America/Sao_Paulo' },
      { provide: ASSISTANT_MODEL_SETTINGS, useValue: settings },
      { provide: ASSISTANT_REPOSITORY, useValue: repository },
      { provide: CLOCK, useValue: () => NOW },
      { provide: AuthService, useClass: FakeSessionAuth },
      { provide: APP_GUARD, useClass: AuthGuard },
    ],
  }).compile();
  const app = moduleRef.createNestApplication({ logger: false });
  await app.init();
  return app;
}

type Method = 'get' | 'post' | 'delete';

const call = (
  app: INestApplication,
  method: Method,
  path: string,
  token?: string,
) => {
  const pending = request(app.getHttpServer())[method](path);
  return token ? pending.set('Authorization', `Bearer ${token}`) : pending;
};

const ROUTES: [Method, string][] = [
  ['get', '/assistant/status'],
  ['get', '/assistant/conversations'],
  ['post', '/assistant/conversations'],
  ['get', '/assistant/conversations/1'],
  ['delete', '/assistant/conversations/1'],
  ['post', '/assistant/conversations/1/messages'],
  ['post', '/assistant/messages/1/refine'],
  ['get', '/assistant/aliases'],
  ['post', '/assistant/aliases'],
  ['delete', '/assistant/aliases/1'],
];

/** Nomes dos eventos do corpo SSE, na ordem. */
const eventNames = (body: string): string[] =>
  [...body.matchAll(/^event: (\w+)$/gm)].map((match) => match[1]);

const ask = (app: INestApplication, id: number, text: unknown) =>
  call(app, 'post', `/assistant/conversations/${id}/messages`, 'admin').send({
    text,
  });

describe('rotas /assistant', () => {
  let app: INestApplication;

  afterEach(() => app.close());

  it.each(ROUTES)(
    '%s %s: 401 sem login e 403 para o caixa',
    async (method, path) => {
      app = await startApp();

      await call(app, method, path).expect(401);
      await call(app, method, path, 'caixa').expect(403);
    },
  );

  it('status do admin sem chave: desligado, com o modelo', async () => {
    app = await startApp();

    const response = await call(
      app,
      'get',
      '/assistant/status',
      'admin',
    ).expect(200);

    expect(response.body).toEqual({
      enabled: false,
      model: 'claude-haiku-5-5',
    });
  });

  it('status do admin com chave: ligado, e a chave não vem na resposta', async () => {
    app = await startApp({
      settings: readModelSettings({ ANTHROPIC_API_KEY: 'sk-segredo' }),
    });

    const response = await call(
      app,
      'get',
      '/assistant/status',
      'admin',
    ).expect(200);

    expect(response.body).toEqual({
      enabled: true,
      model: 'claude-haiku-5-5',
    });
    expect(response.text).not.toContain('sk-segredo');
  });

  it('cria, lista, lê e apaga a própria conversa', async () => {
    app = await startApp();

    const created = await call(
      app,
      'post',
      '/assistant/conversations',
      'admin',
    ).expect(201);
    const id = (created.body as { id: number }).id;
    const list = await call(
      app,
      'get',
      '/assistant/conversations',
      'admin',
    ).expect(200);
    const detail = await call(
      app,
      'get',
      `/assistant/conversations/${id}`,
      'admin',
    ).expect(200);
    await call(app, 'delete', `/assistant/conversations/${id}`, 'admin').expect(
      204,
    );

    expect(list.body).toEqual([
      { id, title: null, lastMessageAt: NOW.toISOString() },
    ]);
    expect(detail.body).toEqual({
      id,
      title: null,
      lastMessageAt: NOW.toISOString(),
      messages: [],
    });
    await call(app, 'get', `/assistant/conversations/${id}`, 'admin').expect(
      404,
    );
  });

  it('conversa de outro admin: 404 para ler e apagar, e ela continua lá', async () => {
    const repository = new FakeAssistantRepository(() => NOW);
    const others = repository.seed({ userId: SESSIONS.outro.id });
    app = await startApp({ repository });

    await call(
      app,
      'get',
      `/assistant/conversations/${others.id}`,
      'admin',
    ).expect(404);
    await call(
      app,
      'delete',
      `/assistant/conversations/${others.id}`,
      'admin',
    ).expect(404);

    expect(repository.conversationIds()).toEqual([others.id]);
  });

  it('id que não é número: 400', async () => {
    app = await startApp();

    await call(app, 'get', '/assistant/conversations/abc', 'admin').expect(400);
  });

  it('pergunta: stream SSE com as etapas, o texto e o done, nessa ordem', async () => {
    const repository = new FakeAssistantRepository(() => NOW);
    const conversation = repository.seed({ userId: SESSIONS.admin.id });
    app = await startApp({ repository, runner: scriptedRunner() });

    const response = await ask(app, conversation.id, 'quanto tenho de fiado?')
      .expect(200)
      .expect('Content-Type', /text\/event-stream/);

    expect(eventNames(response.text)).toEqual([
      'step',
      'delta',
      'delta',
      'done',
    ]);
    expect(response.text).toContain(
      'data: {"tool":"get_fiado_totals","label":"Fiado em aberto"}',
    );
    expect(repository.runs[0].status).toBe('COMPLETED');
  });

  it('outra resposta rodando: 429 em JSON com o código, antes do stream', async () => {
    const repository = new FakeAssistantRepository(() => NOW);
    const conversation = repository.seed({ userId: SESSIONS.admin.id });
    const startedAt = new Date(NOW.getTime() - 10_000);
    repository.seedRun({ userId: 1, status: 'RUNNING', startedAt });
    app = await startApp({ repository, runner: scriptedRunner() });

    const response = await ask(app, conversation.id, 'e agora?')
      .expect(429)
      .expect('Content-Type', /json/);

    expect(response.body).toMatchObject({ code: 'ASSISTANT_BUSY' });
  });

  it('sem chave: 503 ASSISTANT_DISABLED', async () => {
    app = await startApp();

    const response = await ask(app, 1, 'oi').expect(503);

    expect(response.body).toMatchObject({ code: 'ASSISTANT_DISABLED' });
  });

  it('refino: 201 com a mensagem nova; corpo inválido 400; resposta de outro admin 404', async () => {
    const repository = new FakeAssistantRepository(() => NOW);
    const mine = repository.seed({ userId: SESSIONS.admin.id });
    const others = repository.seed({ userId: SESSIONS.outro.id });
    const origin = await seedConsumptionAnswer(repository, mine.id);
    const alien = await seedConsumptionAnswer(repository, others.id);
    app = await startApp({ repository });
    const refine = (id: number, body: object) =>
      call(app, 'post', `/assistant/messages/${id}/refine`, 'admin').send(body);

    const created = await refine(origin, {
      cardIndex: 0,
      optionId: 'esta_semana',
    }).expect(201);
    await refine(origin, { cardIndex: 'zero', optionId: 'esta_semana' }).expect(
      400,
    );
    await refine(alien, { cardIndex: 0, optionId: 'esta_semana' }).expect(404);

    expect(created.body).toMatchObject({
      role: 'ASSISTANT',
      refineOf: origin,
      cards: [{ kind: 'supply_consumption', v: 1 }],
    });
  });

  it('apelidos: lista, apaga (204) e id que não existe é 404', async () => {
    const aliases = new FakeAliasRepository(() => NOW);
    const saved = await aliases.save({
      kind: 'SUPPLY',
      alias: 'mucarela',
      itemIds: [12],
      createdBy: 1,
    });
    app = await startApp({ aliases });

    const listed = await call(app, 'get', '/assistant/aliases', 'admin').expect(
      200,
    );
    await call(app, 'delete', `/assistant/aliases/${saved.id}`, 'admin').expect(
      204,
    );
    await call(app, 'delete', `/assistant/aliases/${saved.id}`, 'admin').expect(
      404,
    );
    await call(app, 'post', '/assistant/aliases', 'admin')
      .send({ messageId: 99, cardIndex: 0, optionId: 'remember' })
      .expect(404);

    expect(listed.body).toEqual([
      {
        id: saved.id,
        kind: 'SUPPLY',
        alias: 'mucarela',
        items: [
          { id: 12, name: 'Queijo mussarela', category: 'Frios', active: true },
        ],
      },
    ]);
  });

  it('texto vazio: 400; conversa de outro admin: 404', async () => {
    const repository = new FakeAssistantRepository(() => NOW);
    const others = repository.seed({ userId: SESSIONS.outro.id });
    const mine = repository.seed({ userId: SESSIONS.admin.id });
    app = await startApp({ repository, runner: scriptedRunner() });

    await ask(app, mine.id, '').expect(400);
    await ask(app, others.id, 'oi').expect(404);

    expect(repository.runs).toEqual([]);
  });
});
