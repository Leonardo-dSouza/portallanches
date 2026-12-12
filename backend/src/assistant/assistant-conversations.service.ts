import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { SessionUser } from '../auth/session-user.js';
import { CLOCK, type Clock } from '../common/clock.js';
import type {
  ConversationDetail,
  ConversationSummary,
} from './contracts/conversation.js';
import { idleCutoff } from './domain/conversation-retention.js';
import {
  ASSISTANT_REPOSITORY,
  type AssistantRepository,
} from './persistence/assistant-repository.js';

const notFound = (conversationId: number) =>
  new NotFoundException(
    `Conversa ${conversationId} não encontrada: esperado o id de uma conversa sua`,
  );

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
   * Abre conversa nova e aproveita para apagar as do usuário paradas há mais de 90 dias.
   *
   * @example await service.create(admin) // { id: 12 }
   */
  async create(user: SessionUser): Promise<{ id: number }> {
    const idleBefore = idleCutoff(this.clock());
    await this.repository.deleteIdleConversations(user.id, idleBefore);
    return { id: await this.repository.createConversation(user.id) };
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
