import type { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AuthGuard } from '../auth/auth.guard.js';
import { AuthService } from '../auth/auth.service.js';
import type { SessionUser } from '../auth/session-user.js';
import { AssistantModule } from './assistant.module.js';
import {
  ASSISTANT_MODEL_SETTINGS,
  readModelSettings,
  type AssistantModelSettings,
} from './runtime/anthropic/model-registry.js';

const SESSIONS: Record<string, SessionUser> = {
  admin: { id: 1, name: 'dono', role: 'ADMIN' },
  caixa: { id: 2, name: 'caixa', role: 'CAIXA' },
};

/** Sessões de mentira: o token é o nome do perfil. */
class FakeSessionAuth {
  authenticate(token: string): SessionUser | undefined {
    return SESSIONS[token];
  }
}

async function startApp(
  settings: AssistantModelSettings,
): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({
    imports: [AssistantModule],
    providers: [
      { provide: AuthService, useClass: FakeSessionAuth },
      { provide: APP_GUARD, useClass: AuthGuard },
    ],
  })
    .overrideProvider(ASSISTANT_MODEL_SETTINGS)
    .useValue(settings)
    .compile();
  const app = moduleRef.createNestApplication({ logger: false });
  await app.init();
  return app;
}

const getStatus = (app: INestApplication, token?: string) => {
  const call = request(app.getHttpServer()).get('/assistant/status');
  return token ? call.set('Authorization', `Bearer ${token}`) : call;
};

describe('GET /assistant/status', () => {
  let app: INestApplication;

  afterEach(() => app.close());

  it('sem login: 401', async () => {
    app = await startApp(readModelSettings({}));

    await getStatus(app).expect(401);
  });

  it('caixa: 403 (assistente é só do dono)', async () => {
    app = await startApp(readModelSettings({ ANTHROPIC_API_KEY: 'sk-x' }));

    await getStatus(app, 'caixa').expect(403);
  });

  it('admin sem chave: desligado, com o modelo', async () => {
    app = await startApp(readModelSettings({}));

    const response = await getStatus(app, 'admin').expect(200);

    expect(response.body).toEqual({
      enabled: false,
      model: 'claude-haiku-5-5',
    });
  });

  it('admin com chave: ligado, e a chave não vem na resposta', async () => {
    app = await startApp(
      readModelSettings({ ANTHROPIC_API_KEY: 'sk-segredo' }),
    );

    const response = await getStatus(app, 'admin').expect(200);

    expect(response.body).toEqual({
      enabled: true,
      model: 'claude-haiku-5-5',
    });
    expect(response.text).not.toContain('sk-segredo');
  });
});
