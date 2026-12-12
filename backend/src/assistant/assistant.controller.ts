import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { Roles } from '../auth/auth-decorators.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { SessionUser } from '../auth/session-user.js';
import { AssistantConversationsService } from './assistant-conversations.service.js';
import type {
  ConversationDetail,
  ConversationSummary,
} from './contracts/conversation.js';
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
    @Inject(AssistantConversationsService)
    private readonly conversations: AssistantConversationsService,
  ) {}

  /** Sem chave no ambiente a aba mostra "desligado" em vez de tentar perguntar. */
  @Get('status')
  status(): AssistantStatus {
    return assistantStatusOf(this.settings);
  }

  @Get('conversations')
  list(@CurrentUser() user: SessionUser): Promise<ConversationSummary[]> {
    return this.conversations.list(user);
  }

  @Post('conversations')
  create(@CurrentUser() user: SessionUser): Promise<{ id: number }> {
    return this.conversations.create(user);
  }

  @Get('conversations/:id')
  read(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<ConversationDetail> {
    return this.conversations.read(user, id);
  }

  @Delete('conversations/:id')
  @HttpCode(204)
  remove(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<void> {
    return this.conversations.remove(user, id);
  }
}
