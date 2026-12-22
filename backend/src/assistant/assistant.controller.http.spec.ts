import type { INestApplication } from '@nestjs/common';
import {
  call,
  NOW,
  SESSIONS,
  startApp,
  type Method,
} from './assistant-http.fixture.js';
import { FakeAssistantRepository } from './persistence/assistant-fakes.fixture.js';
import { readModelSettings } from './runtime/anthropic/model-registry.js';
import { AssistantRunner } from './runtime/assistant-runner.js';
import {
  FakeAssistantModel,
  type ScriptedStep,
} from './runtime/fake-assistant-model.fixture.js';
import { fakeToolkit } from './toolkit/toolkit-fakes.fixture.js';

const FIADO_SCRIPT: ScriptedStep[] = [
  { calls: [{ name: 'get_fiado_totals', input: {} }] },
  { deltas: ['São 2 clientes, ', 'R$ 200,00 no total.'] },
];

/** Runner de verdade sobre o modelo de roteiro e as 11 ferramentas com fakes. */
const scriptedRunner = (script: ScriptedStep[] = FIADO_SCRIPT) =>
  new AssistantRunner(new FakeAssistantModel(script), fakeToolkit());

const ROUTES: [Method, string][] = [
  ['get', '/assistant/status'],
  ['get', '/assistant/conversations'],
  ['post', '/assistant/conversations'],
  ['get', '/assistant/conversations/1'],
  ['delete', '/assistant/conversations/1'],
  ['post', '/assistant/conversations/1/messages'],
  ['get', '/assistant/messages/1/trace'],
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
      { id, title: null, channel: 'TAB', lastMessageAt: NOW.toISOString() },
    ]);
    expect(detail.body).toEqual({
      id,
      title: null,
      channel: 'TAB',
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

  it('rastro: 200 da própria resposta, 404 da alheia', async () => {
    const repository = new FakeAssistantRepository(() => NOW);
    const mine = repository.seed({ userId: SESSIONS.admin.id });
    const others = repository.seed({ userId: SESSIONS.outro.id });
    const answer = repository.addMessage(mine.id, 'ASSISTANT', 'ok');
    const alien = repository.addMessage(others.id, 'ASSISTANT', 'deles');
    app = await startApp({ repository });

    const trace = await call(
      app,
      'get',
      `/assistant/messages/${answer}/trace`,
      'admin',
    ).expect(200);
    await call(
      app,
      'get',
      `/assistant/messages/${alien}/trace`,
      'admin',
    ).expect(404);

    expect(trace.body).toEqual({ run: null, steps: [] });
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
