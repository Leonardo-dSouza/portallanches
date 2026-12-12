import type { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AuthGuard } from '../auth/auth.guard.js';
import { AuthService } from '../auth/auth.service.js';
import type { SessionUser } from '../auth/session-user.js';
import { CLOCK } from '../common/clock.js';
import { AssistantConversationsService } from './assistant-conversations.service.js';
import { AssistantController } from './assistant.controller.js';
import { FakeAssistantRepository } from './persistence/assistant-fakes.fixture.js';
import { ASSISTANT_REPOSITORY } from './persistence/assistant-repository.js';
import {
  ASSISTANT_MODEL_SETTINGS,
  readModelSettings,
  type AssistantModelSettings,
} from './runtime/anthropic/model-registry.js';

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

async function startApp(
  settings: AssistantModelSettings = readModelSettings({}),
  repository = new FakeAssistantRepository(() => NOW),
): Promise<INestApplication> {
  // Só o controller e o que ele usa: o AssistantModule inteiro puxa os módulos das telas (e o Prisma).
  const moduleRef = await Test.createTestingModule({
    controllers: [AssistantController],
    providers: [
      AssistantConversationsService,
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
];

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
    app = await startApp(
      readModelSettings({ ANTHROPIC_API_KEY: 'sk-segredo' }),
    );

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
    app = await startApp(undefined, repository);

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
});
