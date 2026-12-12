import { Module } from '@nestjs/common';
import { CLOCK } from '../common/clock.js';
import { AssistantConversationsService } from './assistant-conversations.service.js';
import { AssistantController } from './assistant.controller.js';
import { ASSISTANT_REPOSITORY } from './persistence/assistant-repository.js';
import { PrismaAssistantRepository } from './persistence/prisma-assistant.repository.js';
import {
  ASSISTANT_MODEL_SETTINGS,
  readModelSettings,
} from './runtime/anthropic/model-registry.js';

/** Assistente do dono (Etapa 1: aba, só leitura). Plano em docs/superpowers/plans/2026-12-10-assistente-etapa-1.md. */
@Module({
  controllers: [AssistantController],
  providers: [
    {
      provide: ASSISTANT_MODEL_SETTINGS,
      useFactory: () => readModelSettings(process.env),
    },
    { provide: CLOCK, useValue: () => new Date() },
    { provide: ASSISTANT_REPOSITORY, useClass: PrismaAssistantRepository },
    AssistantConversationsService,
  ],
})
export class AssistantModule {}
