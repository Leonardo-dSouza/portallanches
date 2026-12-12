import { Inject, Injectable } from '@nestjs/common';
import type { SessionUser } from '../auth/session-user.js';
import { toBusinessDate } from '../closing/business-date.js';
import { BUSINESS_TIMEZONE, CLOCK, type Clock } from '../common/clock.js';
import { parseQuestion } from './ask-input.js';
import {
  ASSISTANT_LOG,
  assistantLogEntry,
  type AssistantLog,
} from './assistant-log.js';
import {
  assistantRejection,
  conversationNotFound,
} from './assistant-errors.js';
import { MODEL_PRICES } from './constants/model-prices.js';
import type { ChatMessage } from './contracts/assistant-model.js';
import type { ConversationDetail } from './contracts/conversation.js';
import type { AssistantErrorCode } from './contracts/assistant-run.js';
import type {
  AssistantStreamEvent,
  EmitEvent,
} from './contracts/stream-events.js';
import { quotaRejection } from './domain/assistant-quota.js';
import { conversationTitle } from './domain/conversation-title.js';
import { conversationWindow } from './domain/conversation-window.js';
import {
  ASSISTANT_REPOSITORY,
  type AssistantRepository,
} from './persistence/assistant-repository.js';
import { ERROR_MESSAGES } from './constants/assistant-instructions.js';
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
): ChatMessage[] {
  const asked = {
    id: 0,
    role: 'USER' as const,
    content: question,
    sources: [],
    createdAt: at,
  };
  return conversationWindow([...conversation.messages, asked]);
}

const errorEvent = (code: AssistantErrorCode): AssistantStreamEvent => ({
  type: 'error',
  code,
  message: ERROR_MESSAGES[code],
});

/** Pergunta aceita e gravada, pronta para o stream. */
export type PreparedQuestion = {
  user: SessionUser;
  conversationId: number;
  runId: number;
  messages: ChatMessage[];
  startedAt: Date;
};

export type AnswerChannel = { signal: AbortSignal; emit: EmitEvent };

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
    await this.checkQuota(user.id);
    return this.record(runner, user, conversation, question);
  }

  async answer(prepared: PreparedQuestion, channel: AnswerChannel) {
    const runner = this.requireRunner();
    const { user, messages } = prepared;
    const today = toBusinessDate(this.clock(), this.timeZone);
    const result = await runner.run({ user, messages, today, ...channel });
    await this.close(prepared, result, channel.emit);
  }

  private requireRunner(): AssistantRunner {
    if (!this.runner) throw assistantRejection('ASSISTANT_DISABLED');
    return this.runner;
  }

  private async checkQuota(userId: number): Promise<void> {
    const now = this.clock();
    const since = new Date(now.getTime() - QUOTA_LOOKBACK_MS);
    const runs = await this.repository.listRunsSince(userId, since);
    const rejection = quotaRejection(runs, now, this.timeZone);
    if (rejection) throw assistantRejection(rejection);
  }

  private async record(
    runner: AssistantRunner,
    user: SessionUser,
    conversation: ConversationDetail,
    question: string,
  ): Promise<PreparedQuestion> {
    const at = this.clock();
    const conversationId = conversation.id;
    const title = conversationTitle(question);
    const content = question;
    await this.repository.addQuestion(conversationId, { content, title, at });
    const { provider, model } = runner.model;
    const run = { userId: user.id, conversationId, provider, model };
    const runId = await this.repository.startRun({ ...run, startedAt: at });
    const messages = windowWith(conversation, question, at);
    return { user, conversationId, runId, messages, startedAt: at };
  }

  /** Grava a resposta (ou avisa o erro), fecha o registro e escreve a linha de log. */
  private async close(
    prepared: PreparedQuestion,
    result: RunResult,
    emit: EmitEvent,
  ): Promise<void> {
    const finishedAt = this.clock();
    const durationMs = finishedAt.getTime() - prepared.startedAt.getTime();
    const pricing = MODEL_PRICES[this.requireRunner().model.model];
    const finished = finishedRunOf(result, pricing, { durationMs, finishedAt });
    await this.deliver(prepared, result, emit);
    await this.repository.finishRun(prepared.runId, finished);
    const detail = result.status === 'FAILED' ? result.detail : null;
    const ids = { runId: prepared.runId, userId: prepared.user.id };
    this.log(assistantLogEntry(ids, finished, detail));
  }

  private async deliver(
    prepared: PreparedQuestion,
    result: RunResult,
    emit: EmitEvent,
  ): Promise<void> {
    if (result.status === 'FAILED') {
      if (result.code) emit(errorEvent(result.code));
      return;
    }
    const { text, originalText, sources } = result.answer;
    const messageId = await this.repository.addAnswer(prepared.conversationId, {
      content: text,
      originalContent: originalText,
      sources,
      at: this.clock(),
    });
    emit({ type: 'done', messageId, sources });
  }
}
