import type {
  FinishedRun,
  NewRun,
  RecentRun,
  RunStepRecord,
  TraceView,
} from '../contracts/assistant-run.js';
import type {
  ConversationChannel,
  ConversationDetail,
  ConversationSummary,
  SavedAnswer,
  StoredAnswer,
} from '../contracts/conversation.js';

export const ASSISTANT_REPOSITORY = Symbol('ASSISTANT_REPOSITORY');

/** Tabelas `assistant_*`. Toda leitura e remoção leva o dono: conversa alheia some como inexistente. */
export interface AssistantRepository {
  /** Mais recente primeiro. */
  listConversations(userId: number): Promise<ConversationSummary[]>;
  /** Devolve o id da conversa nova, sem título. */
  createConversation(
    userId: number,
    channel: ConversationChannel,
  ): Promise<number>;
  /** Conversa mais recente do usuário no canal com mensagem desde `since`; `null` sem nenhuma. */
  findRecentConversation(
    userId: number,
    channel: ConversationChannel,
    since: Date,
  ): Promise<number | null>;
  /** Apaga as conversas do usuário com a última mensagem antes de `idleBefore`; devolve quantas. */
  deleteIdleConversations(userId: number, idleBefore: Date): Promise<number>;
  /** O mesmo para todos os usuários (limpeza na subida). */
  deleteAllIdleConversations(idleBefore: Date): Promise<number>;
  findConversation(
    userId: number,
    conversationId: number,
  ): Promise<ConversationDetail | null>;
  /** `false` quando a conversa não existe ou é de outro usuário. */
  deleteConversation(userId: number, conversationId: number): Promise<boolean>;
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
  /**
   * Abre a execução só se o `guard` deixar, numa transação com trava por usuário (`pg_advisory_xact_lock`):
   * duas perguntas ao mesmo tempo não passam juntas. O `guard` lança a rejeição.
   */
  startRunExclusive(
    run: NewRun & { startedAt: Date },
    since: Date,
    guard: (runs: RecentRun[]) => void,
  ): Promise<number>;
  finishRun(runId: number, run: FinishedRun): Promise<void>;
  /** Fecha como FAILED as execuções que um reinício deixou abertas; devolve quantas. Só na subida. */
  failRunning(at: Date): Promise<number>;
  addSteps(runId: number, steps: RunStepRecord[]): Promise<void>;
  /** Resposta do assistente numa conversa do usuário; `null` se não existe ou é de outro. */
  findAnswerMessage(
    userId: number,
    messageId: number,
  ): Promise<StoredAnswer | null>;
  findStep(runId: number, stepIndex: number): Promise<RunStepRecord | null>;
  /** Rastro de uma mensagem do usuário; `null` se a mensagem não existe ou é de outro. */
  listTrace(userId: number, messageId: number): Promise<TraceView | null>;
  /** Apaga os passos de execuções iniciadas antes da data (retenção de 90 dias); devolve quantos. */
  deleteStepsBefore(before: Date): Promise<number>;
}
