import { Inject, Injectable } from '@nestjs/common';
import type { SessionUser } from '../auth/session-user.js';
import { CLOCK, type Clock } from '../common/clock.js';
import type { TraceView } from './contracts/assistant-run.js';
import type {
  ConversationChannel,
  ConversationDetail,
  ConversationSummary,
} from './contracts/conversation.js';
import { answerNotFound, conversationNotFound } from './assistant-errors.js';
import {
  CONVERSATION_IDLE_MS,
  idleCutoff,
} from './domain/conversation-retention.js';
import {
  ASSISTANT_REPOSITORY,
  type AssistantRepository,
} from './persistence/assistant-repository.js';

const notFound = conversationNotFound;

/** Conversas do assistente: cada usuário só vê e apaga as próprias (alheia = 404, como no Stardust). */
@Injectable()
export class AssistantConversationsService {
  constructor(
    @Inject(ASSISTANT_REPOSITORY)
    private readonly repository: AssistantRepository,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  list(user: SessionUser): Promise<ConversationSummary[]> {
    return this.repository.listConversations(user.id);
  }

  /**
   * Abre conversa nova e aproveita para apagar as do usuário paradas há mais de 90 dias e os passos do rastro
   * de execuções com mais de 90 dias (risco 7: a execução fica para cota e custo, a saída das ferramentas não).
   *
   * @example await service.create(admin) // { id: 12 }
   */
  async create(
    user: SessionUser,
    channel: ConversationChannel = 'TAB',
  ): Promise<{ id: number }> {
    const idleBefore = idleCutoff(this.clock());
    await this.repository.deleteIdleConversations(user.id, idleBefore);
    await this.repository.deleteStepsBefore(idleBefore);
    return { id: await this.repository.createConversation(user.id, channel) };
  }

  /**
   * Conversa em andamento do usuário num canal sem botão "Nova conversa": a que teve mensagem nas últimas 6 h, ou
   * uma nova, para um assunto velho não confundir a resposta.
   *
   * @example await service.currentFor(admin, 'WHATSAPP') // 12
   */
  async currentFor(
    user: SessionUser,
    channel: ConversationChannel,
  ): Promise<number> {
    const since = new Date(this.clock().getTime() - CONVERSATION_IDLE_MS);
    const recent = await this.repository.findRecentConversation(
      user.id,
      channel,
      since,
    );
    return recent ?? (await this.create(user, channel)).id;
  }

  /**
   * Painel "Rastro" de uma resposta: execução (custo, tokens) e passos na ordem; sem execução, vazio.
   *
   * @example await service.trace(admin, 42) // { run: { model: 'claude-haiku-5-5', ... }, steps: [...] }
   */
  async trace(user: SessionUser, messageId: number): Promise<TraceView> {
    const trace = await this.repository.listTrace(user.id, messageId);
    if (!trace) throw answerNotFound(messageId);
    return trace;
  }

  async read(
    user: SessionUser,
    conversationId: number,
  ): Promise<ConversationDetail> {
    const found = await this.repository.findConversation(
      user.id,
      conversationId,
    );
    if (!found) throw notFound(conversationId);
    return found;
  }

  async remove(user: SessionUser, conversationId: number): Promise<void> {
    const deleted = await this.repository.deleteConversation(
      user.id,
      conversationId,
    );
    if (!deleted) throw notFound(conversationId);
  }
}
