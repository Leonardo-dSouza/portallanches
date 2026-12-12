import type {
  FinishedRun,
  NewRun,
  RecentRun,
} from '../contracts/assistant-run.js';
import type {
  ConversationDetail,
  ConversationSummary,
  SavedAnswer,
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
  /** Execuções do usuário iniciadas desde `since` (cota do dia e resposta em andamento). */
  listRunsSince(userId: number, since: Date): Promise<RecentRun[]>;
  /** Grava a pergunta e move a conversa para o topo; `title` só entra se a conversa ainda não tem. */
  addQuestion(
    conversationId: number,
    question: { content: string; title: string; at: Date },
  ): Promise<void>;
  /** Grava a resposta e devolve o id da mensagem (vai no `done`). */
  addAnswer(
    conversationId: number,
    answer: SavedAnswer & { at: Date },
  ): Promise<number>;
  /** Abre o registro como `RUNNING` e devolve o id. */
  startRun(run: NewRun & { startedAt: Date }): Promise<number>;
  finishRun(runId: number, run: FinishedRun): Promise<void>;
}
