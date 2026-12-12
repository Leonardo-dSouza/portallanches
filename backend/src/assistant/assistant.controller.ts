import { Controller, Get, Inject } from '@nestjs/common';
import { Roles } from '../auth/auth-decorators.js';
import {
  ASSISTANT_MODEL_SETTINGS,
  assistantStatusOf,
  type AssistantModelSettings,
  type AssistantStatus,
} from './runtime/anthropic/model-registry.js';

/** Assistente do dono: toda rota é só do admin (o @Roles na classe vale para as rotas que vierem). */
@Roles('ADMIN')
@Controller('assistant')
export class AssistantController {
  constructor(
    @Inject(ASSISTANT_MODEL_SETTINGS)
    private readonly settings: AssistantModelSettings,
  ) {}

  /** Sem chave no ambiente a aba mostra "desligado" em vez de tentar perguntar. */
  @Get('status')
  status(): AssistantStatus {
    return assistantStatusOf(this.settings);
  }
}
