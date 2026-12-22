import { Inject, Injectable } from '@nestjs/common';
import type { SessionUser } from '../auth/session-user.js';
import { toBusinessDate } from '../closing/business-date.js';
import { BUSINESS_TIMEZONE, CLOCK, type Clock } from '../common/clock.js';
import { parseQuestion } from './ask-input.js';
import {
  ASSISTANT_LOG,
  assistantFailureEntry,
  assistantLogEntry,
  type AssistantLog,
} from './assistant-log.js';
import {
  assistantRejection,
  conversationNotFound,
  errorEvent,
} from './assistant-errors.js';
import { MODEL_PRICES } from './constants/model-prices.js';
import type { ChatMessage } from './contracts/assistant-model.js';
import type {
  ConversationChannel,
  ConversationDetail,
} from './contracts/conversation.js';
import type { FinishedRun, RecentRun } from './contracts/assistant-run.js';
import type {
  AssistantStreamEvent,
  EmitEvent,
} from './contracts/stream-events.js';
import { quotaRejection } from './domain/assistant-quota.js';
import { conversationTitle } from './domain/conversation-title.js';
import {
  conversationWindow,
  type ConversationWindow,
} from './domain/conversation-window.js';
import {
  ASSISTANT_REPOSITORY,
  type AssistantRepository,
} from './persistence/assistant-repository.js';
import type { AssistantRunner, RunResult } from './runtime/assistant-runner.js';
import { finishedRunOf } from './runtime/run-record.js';

/** Nulo quando não há chave: o assistente está desligado. */
export const ASSISTANT_RUNNER = Symbol('ASSISTANT_RUNNER');

// O dia de negócio vira à meia-noite no fuso da lanchonete; 36 h para trás cobrem o dia todo com folga.
const QUOTA_LOOKBACK_MS = 36 * 60 * 60 * 1000;

/** A janela que vai ao modelo termina na pergunta nova (ainda sem id). */
function windowWith(
  conversation: ConversationDetail,
  question: string,
  at: Date,
): ConversationWindow {
  const asked = {
    id: 0,
    role: 'USER' as const,
    content: question,
    sources: [],
    cards: [],
    unverified: [],
    runId: null,
    refineOf: null,
    createdAt: at,
  };
  return conversationWindow([...conversation.messages, asked]);
}

/** Pergunta aceita e gravada, pronta para o stream. */
export type PreparedQuestion = {
  user: SessionUser;
  conversationId: number;
  channel: ConversationChannel;
  runId: number;
  messages: ChatMessage[];
  /** Evidências da janela para a conferência e o `calcular`. */
  questions: string[];
  cardTexts: string[];
  startedAt: Date;
};

export type AnswerChannel = { signal: AbortSignal; emit: EmitEvent };

const idsOf = (prepared: PreparedQuestion) => ({
  runId: prepared.runId,
  userId: prepared.user.id,
});

/** O que o runner precisa da pergunta; o resto do preparo é só do registro. */
const questionOf = ({
  user,
  messages,
  runId,
  questions,
  cardTexts,
  channel,
}: PreparedQuestion) => ({
  user,
  messages,
  runId,
  questions,
  cardTexts,
  channel,
});

/**
 * Uma pergunta ao assistente: confere tudo antes do stream (desligado, corpo, dono, cota), grava a pergunta
 * e o registro, roda o runner e fecha com a resposta (ou o erro), o registro e uma linha de log.
 *
 * @example const prepared = await asker.prepare(admin, 3, { text: 'quanto pão pedir?' }); await asker.answer(prepared, channel);
 */
@Injectable()
export class AskAssistantService {
  constructor(
    @Inject(ASSISTANT_RUNNER) private readonly runner: AssistantRunner | null,
    @Inject(ASSISTANT_REPOSITORY)
    private readonly repository: AssistantRepository,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(BUSINESS_TIMEZONE) private readonly timeZone: string,
    @Inject(ASSISTANT_LOG) private readonly log: AssistantLog,
  ) {}

  async prepare(
    user: SessionUser,
    conversationId: number,
    body: unknown,
  ): Promise<PreparedQuestion> {
    const runner = this.requireRunner();
    const question = parseQuestion(body);
    const conversation = await this.repository.findConversation(
      user.id,
      conversationId,
    );
    if (!conversation) throw conversationNotFound(conversationId);
    return this.record(runner, user, conversation, question);
  }

  /** Nunca lança: depois dos cabeçalhos do stream, toda falha vira evento `error` e linha de log. */
  async answer(
    prepared: PreparedQuestion,
    channel: AnswerChannel,
  ): Promise<void> {
    const runner = this.requireRunner();
    const today = toBusinessDate(this.clock(), this.timeZone);
    const request = { ...questionOf(prepared), today, ...channel };
    try {
      const result = await runner.run(request);
      await this.close(prepared, result, channel.emit);
    } catch (error) {
      // O runner não lança; o que chega aqui é o banco. A aba recebe o aviso genérico, sem detalhe.
      channel.emit(errorEvent('PROVIDER_UNAVAILABLE'));
      this.log(assistantFailureEntry(idsOf(prepared), error));
    }
  }

  private requireRunner(): AssistantRunner {
    if (!this.runner) throw assistantRejection('ASSISTANT_DISABLED');
    return this.runner;
  }

  /**
   * Abre a execução sob a trava do usuário no banco: duas perguntas ao mesmo tempo não passam juntas pela
   * cota (a segunda vê a primeira RUNNING e recebe ASSISTANT_BUSY).
   */
  private startRun(
    runner: AssistantRunner,
    run: { userId: number; conversationId: number },
    at: Date,
  ): Promise<number> {
    const { provider, model } = runner.model;
    const since = new Date(at.getTime() - QUOTA_LOOKBACK_MS);
    const guard = (runs: RecentRun[]) => {
      const rejection = quotaRejection(runs, at, this.timeZone);
      if (rejection) throw assistantRejection(rejection);
    };
    const opened = { ...run, provider, model, startedAt: at };
    return this.repository.startRunExclusive(opened, since, guard);
  }

  private async record(
    runner: AssistantRunner,
    user: SessionUser,
    conversation: ConversationDetail,
    question: string,
  ): Promise<PreparedQuestion> {
    const at = this.clock();
    const conversationId = conversation.id;
    const run = { userId: user.id, conversationId };
    // A execução abre antes da pergunta: recusada pela cota, nada fica gravado.
    const runId = await this.startRun(runner, run, at);
    const title = conversationTitle(question);
    const content = question;
    await this.repository.addQuestion(conversationId, { content, title, at });
    const window = windowWith(conversation, question, at);
    const { channel } = conversation;
    return { user, conversationId, channel, runId, ...window, startedAt: at };
  }

  /** Grava a resposta e o fecho antes do evento final: `done` só sai com tudo no banco. */
  private async close(
    prepared: PreparedQuestion,
    result: RunResult,
    emit: EmitEvent,
  ): Promise<void> {
    const finished = this.finishedOf(prepared, result);
    const final = await this.finalEvent(prepared, result);
    await this.repository.addSteps(prepared.runId, result.trace.steps);
    await this.repository.finishRun(prepared.runId, finished);
    if (final) emit(final);
    const detail = result.status === 'FAILED' ? result.detail : null;
    this.log(assistantLogEntry(idsOf(prepared), finished, detail));
  }

  private finishedOf(
    prepared: PreparedQuestion,
    result: RunResult,
  ): FinishedRun {
    const finishedAt = this.clock();
    const durationMs = finishedAt.getTime() - prepared.startedAt.getTime();
    const pricing = MODEL_PRICES[this.requireRunner().model.model];
    return finishedRunOf(result, pricing, { durationMs, finishedAt });
  }

  /** `done` com o id da resposta gravada, `error` com o código, ou nada quando a aba fechou. */
  private async finalEvent(
    prepared: PreparedQuestion,
    result: RunResult,
  ): Promise<AssistantStreamEvent | null> {
    if (result.status === 'FAILED') {
      return result.code ? errorEvent(result.code) : null;
    }
    const { text, originalText, sources, cards, unverified } = result.answer;
    const messageId = await this.repository.addAnswer(prepared.conversationId, {
      content: text,
      originalContent: originalText,
      sources,
      cards,
      unverified,
      runId: prepared.runId,
      refineOf: null,
      at: this.clock(),
    });
    return { type: 'done', messageId, sources, unverified };
  }
}
