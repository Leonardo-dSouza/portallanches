// App de teste das rotas /assistant: só o controller e o que ele usa, sobre os repositórios e o toolkit de mentira.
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
import { answerCardOf } from './domain/answer-card.js';
import { ItemAliasesService } from './item-aliases.service.js';
import { ALIAS_REPOSITORY } from './persistence/alias-repository.js';
import { FakeAssistantRepository } from './persistence/assistant-fakes.fixture.js';
import { ASSISTANT_REPOSITORY } from './persistence/assistant-repository.js';
import {
  FakeAliasRepository,
  FakeShortcutRepository,
} from './persistence/learning-fakes.fixture.js';
import { PrismaProductLinesSource } from './persistence/prisma-product-lines.source.js';
import { PrismaSupplyCatalogSource } from './persistence/prisma-supply-catalog.source.js';
import { SHORTCUT_REPOSITORY } from './persistence/shortcut-repository.js';
import { RefineAnswerService } from './refine-answer.service.js';
import {
  ASSISTANT_MODEL_SETTINGS,
  readModelSettings,
  type AssistantModelSettings,
} from './runtime/anthropic/model-registry.js';
import type { AssistantRunner } from './runtime/assistant-runner.js';
import { ShortcutsService } from './shortcuts.service.js';
import { AssistantToolkit } from './toolkit/assistant-toolkit.js';
import { fakeToolkit } from './toolkit/toolkit-fakes.fixture.js';
import { FakeProductRecords } from './tools/product-fakes.fixture.js';
import { FakeSupplyCatalog } from './tools/supply-fakes.fixture.js';
import { OWNER_CONTEXT } from './tools/tool-fakes.fixture.js';

export const SESSIONS: Record<string, SessionUser> = {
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

export const NOW = new Date('2026-12-11T22:00:00.000Z');

/** Resposta com o cartão da ferramenta, como o runner grava (execução, passo e cartão ligado a ele). */
export async function seedToolAnswer(
  repository: FakeAssistantRepository,
  conversationId: number,
  tool: string,
  input: Record<string, unknown>,
): Promise<number> {
  const outcome = await fakeToolkit().run(tool, input, OWNER_CONTEXT);
  if (!outcome.ok || !outcome.card) throw new Error(`${tool} sem cartão`);
  const run = repository.seedRun({ userId: 0, conversationId });
  await repository.addSteps(run.id, [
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
  return repository.addMessage(conversationId, 'ASSISTANT', tool, {
    cards: [card],
  });
}

export type AppOptions = {
  settings?: AssistantModelSettings;
  repository?: FakeAssistantRepository;
  runner?: AssistantRunner | null;
  aliases?: FakeAliasRepository;
};

export async function startApp(
  options: AppOptions = {},
): Promise<INestApplication> {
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
      ShortcutsService,
      {
        provide: SHORTCUT_REPOSITORY,
        useValue: new FakeShortcutRepository(() => NOW),
      },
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

export type Method = 'get' | 'post' | 'patch' | 'delete';

export const call = (
  app: INestApplication,
  method: Method,
  path: string,
  token?: string,
) => {
  const pending = request(app.getHttpServer())[method](path);
  return token ? pending.set('Authorization', `Bearer ${token}`) : pending;
};
