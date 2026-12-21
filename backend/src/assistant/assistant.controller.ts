import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { Roles } from '../auth/auth-decorators.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { SessionUser } from '../auth/session-user.js';
import { streamAnswer } from './answer-stream.js';
import { AskAssistantService } from './ask-assistant.service.js';
import { AssistantConversationsService } from './assistant-conversations.service.js';
import type { TraceView } from './contracts/assistant-run.js';
import type {
  ConversationDetail,
  ConversationMessage,
  ConversationSummary,
} from './contracts/conversation.js';
import { ItemAliasesService, type AliasView } from './item-aliases.service.js';
import { RefineAnswerService } from './refine-answer.service.js';
import { ShortcutsService, type ShortcutView } from './shortcuts.service.js';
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
    @Inject(AskAssistantService) private readonly asker: AskAssistantService,
    @Inject(RefineAnswerService) private readonly refiner: RefineAnswerService,
    @Inject(ItemAliasesService) private readonly aliases: ItemAliasesService,
    @Inject(ShortcutsService) private readonly shortcuts: ShortcutsService,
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

  /**
   * Pergunta com resposta em SSE. As recusas (corpo 400, conversa alheia 404, cota 429, desligado 503) saem
   * como JSON antes do stream; depois dos cabeçalhos, tudo vira evento (`step`, `delta`, ..., `done`/`error`).
   *
   * @example POST /assistant/conversations/3/messages { "text": "quanto pão pedir para sexta?" }
   */
  @Post('conversations/:id/messages')
  // O Nest põe 201 no POST mesmo com @Res(); a resposta é um stream, não um recurso criado.
  @HttpCode(200)
  async ask(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: unknown,
    @Res() response: Response,
  ): Promise<void> {
    const prepared = await this.asker.prepare(user, id, body);
    await streamAnswer(response, (channel) =>
      this.asker.answer(prepared, channel),
    );
  }

  /** Rastro de uma resposta da própria conversa (alheia = 404): passos com entrada, saída, tempo e tokens. */
  @Get('messages/:id/trace')
  trace(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<TraceView> {
    return this.conversations.trace(user, id);
  }

  /**
   * Clique num botão de cartão: refaz a consulta sem o modelo e devolve a mensagem nova (JSON, sem stream).
   * Corpo inválido 400, resposta alheia 404, opção que não está no cartão 422, outra resposta rodando 429.
   *
   * @example POST /assistant/messages/42/refine { "cardIndex": 0, "optionId": "mes-2026-11" }
   */
  @Post('messages/:id/refine')
  refine(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: unknown,
  ): Promise<ConversationMessage> {
    return this.refiner.refine(user, id, body);
  }

  /** Lista "Apelidos": o que o dono ensinou, com os itens válidos de cada apelido. */
  @Get('aliases')
  listAliases(): Promise<AliasView[]> {
    return this.aliases.list();
  }

  /**
   * Segundo clique em "Lembrar que …": grava o apelido da opção gravada no cartão (422 para outra opção).
   *
   * @example POST /assistant/aliases { "messageId": 42, "cardIndex": 0, "optionId": "remember" }
   */
  @Post('aliases')
  learnAlias(
    @CurrentUser() user: SessionUser,
    @Body() body: unknown,
  ): Promise<AliasView> {
    return this.aliases.learn(user, body);
  }

  @Delete('aliases/:id')
  @HttpCode(204)
  removeAlias(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.aliases.remove(id);
  }

  /** Perguntas salvas do dono, na ordem em que fixou (botões acima do campo da pergunta). */
  @Get('shortcuts')
  listShortcuts(@CurrentUser() user: SessionUser): Promise<ShortcutView[]> {
    return this.shortcuts.list(user);
  }

  /**
   * Fixa um cartão: guarda a ferramenta e a entrada com período relativo. Até 8 (409 com o total).
   *
   * @example POST /assistant/shortcuts { "messageId": 42, "cardIndex": 0, "label": "Cocas da semana" }
   */
  @Post('shortcuts')
  pinShortcut(
    @CurrentUser() user: SessionUser,
    @Body() body: unknown,
  ): Promise<ShortcutView> {
    return this.shortcuts.create(user, body);
  }

  @Patch('shortcuts/:id')
  renameShortcut(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: unknown,
  ): Promise<ShortcutView> {
    return this.shortcuts.rename(user, id, body);
  }

  @Delete('shortcuts/:id')
  @HttpCode(204)
  removeShortcut(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<void> {
    return this.shortcuts.remove(user, id);
  }

  /**
   * Roda a pergunta salva na conversa: grava o rótulo como pergunta e a resposta só com o cartão (sem modelo).
   *
   * @example POST /assistant/shortcuts/5/run { "conversationId": 3 }
   */
  @Post('shortcuts/:id/run')
  runShortcut(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: unknown,
  ): Promise<ConversationMessage> {
    return this.shortcuts.run(user, id, body);
  }
}
