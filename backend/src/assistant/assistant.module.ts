import { Module } from '@nestjs/common';
import { AssistantController } from './assistant.controller.js';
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
  ],
})
export class AssistantModule {}
