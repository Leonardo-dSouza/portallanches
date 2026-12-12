import type {
  ConversationDetail,
  ConversationSummary,
} from '../contracts/conversation.js';

export const ASSISTANT_REPOSITORY = Symbol('ASSISTANT_REPOSITORY');

/** Tabelas `assistant_*`. Toda leitura e remoção leva o dono: conversa alheia some como inexistente. */
export interface AssistantRepository {
  /** Mais recente primeiro. */
  listConversations(userId: number): Promise<ConversationSummary[]>;
  /** Devolve o id da conversa nova, sem título. */
  createConversation(userId: number): Promise<number>;
  /** Apaga as conversas do usuário com a última mensagem antes de `idleBefore`; devolve quantas. */
  deleteIdleConversations(userId: number, idleBefore: Date): Promise<number>;
  findConversation(
    userId: number,
    conversationId: number,
  ): Promise<ConversationDetail | null>;
  /** `false` quando a conversa não existe ou é de outro usuário. */
  deleteConversation(userId: number, conversationId: number): Promise<boolean>;
}
