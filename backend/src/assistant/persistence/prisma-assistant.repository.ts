import { Inject, Injectable } from '@nestjs/common';
import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';
import { DATABASE_CLIENT } from '../../prisma/prisma.service.js';
import type { AnswerCard } from '../contracts/answer-parts.js';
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
  ConversationMessage,
  ConversationSummary,
  MessageRole,
  MessageSource,
  SavedAnswer,
  StoredAnswer,
} from '../contracts/conversation.js';
import type { AssistantRepository } from './assistant-repository.js';

/** Espaço da trava por usuário (forma de duas chaves: não cruza com a trava de uma chave dos custos). */
export const ASSISTANT_RUN_LOCK = 20261220;

type MessageRow = {
  id: number;
  role: MessageRole;
  content: string;
  sources: unknown;
  cards: unknown;
  unverified: unknown;
  runId: number | null;
  refineOf: number | null;
  createdAt: Date;
};

type StepRow = Omit<RunStepRecord, 'outcome'> & { outcome: string | null };

const SUMMARY_FIELDS = {
  id: true,
  title: true,
  channel: true,
  lastMessageAt: true,
} as const;
const MESSAGE_FIELDS = {
  id: true,
  role: true,
  content: true,
  sources: true,
  cards: true,
  unverified: true,
  runId: true,
  refineOf: true,
  createdAt: true,
} as const;
const ANSWER_FIELDS = {
  id: true,
  conversationId: true,
  content: true,
  runId: true,
  cards: true,
  unverified: true,
} as const;
const STEP_FIELDS = {
  index: true,
  kind: true,
  tool: true,
  input: true,
  output: true,
  outcome: true,
  durationMs: true,
  inputTokens: true,
  outputTokens: true,
  cachedTokens: true,
} as const;
const TRACE_RUN_FIELDS = {
  model: true,
  provider: true,
  status: true,
  durationMs: true,
  inputTokens: true,
  outputTokens: true,
  cachedTokens: true,
  costMicroUsd: true,
  unverifiedCount: true,
} as const;
const QUOTA_FIELDS = { status: true, startedAt: true, provider: true } as const;

const isSource = (value: unknown): value is MessageSource =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as MessageSource).tool === 'string' &&
  typeof (value as MessageSource).label === 'string';

/** Só `{ tool, label }` sai do jsonb: o que a tela mostra no "De onde veio". */
const toSources = (raw: unknown): MessageSource[] =>
  Array.isArray(raw)
    ? raw.filter(isSource).map(({ tool, label }) => ({ tool, label }))
    : [];

const isCard = (value: unknown): value is AnswerCard =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as AnswerCard).kind === 'string' &&
  typeof (value as AnswerCard).v === 'number' &&
  Array.isArray((value as AnswerCard).options);

/** Cartões do jsonb: o que não tem `kind`, `v` e `options` fica de fora (o front cai no texto pela versão). */
const toCards = (raw: unknown): AnswerCard[] =>
  Array.isArray(raw) ? raw.filter(isCard) : [];

const toStrings = (raw: unknown): string[] =>
  Array.isArray(raw)
    ? raw.filter((value): value is string => typeof value === 'string')
    : [];

/**
 * Linha de `assistant_messages` → mensagem da conversa, com fontes, cartões e marcas conferidos.
 *
 * @example toConversationMessage(row).sources // [{ tool: 'GetSalesSummaryTool', label: 'Vendas' }]
 */
export function toConversationMessage(row: MessageRow): ConversationMessage {
  return {
    ...row,
    sources: toSources(row.sources),
    cards: toCards(row.cards),
    unverified: toStrings(row.unverified),
  };
}

const toStep = ({ outcome, ...step }: StepRow): RunStepRecord => ({
  ...step,
  outcome: outcome === 'ok' || outcome === 'error' ? outcome : null,
});

const json = (value: unknown): Prisma.InputJsonValue =>
  value as Prisma.InputJsonValue;

/** Linha da resposta: texto mostrado, original quando trocado, fontes, cartões e a execução. */
const answerRow = (
  conversationId: number,
  answer: SavedAnswer & { at: Date },
) => ({
  conversationId,
  role: 'ASSISTANT' as const,
  content: answer.content,
  originalContent: answer.originalContent,
  sources: answer.sources,
  cards: json(answer.cards),
  unverified: answer.unverified,
  runId: answer.runId,
  refineOf: answer.refineOf,
  createdAt: answer.at,
});

/** Saída e entrada nulas viram `Prisma.DbNull` (coluna nula), não o JSON `null`. */
const stepRow = (runId: number, step: RunStepRecord) => ({
  ...step,
  runId,
  input: step.input === null ? Prisma.DbNull : json(step.input),
  output: step.output === null ? Prisma.DbNull : json(step.output),
});

@Injectable()
export class PrismaAssistantRepository implements AssistantRepository {
  constructor(@Inject(DATABASE_CLIENT) private readonly prisma: PrismaClient) {}

  listConversations(userId: number): Promise<ConversationSummary[]> {
    return this.prisma.assistantConversation.findMany({
      where: { userId },
      select: SUMMARY_FIELDS,
      orderBy: [{ lastMessageAt: 'desc' }, { id: 'desc' }],
    });
  }

  async createConversation(
    userId: number,
    channel: ConversationChannel,
  ): Promise<number> {
    const created = await this.prisma.assistantConversation.create({
      data: { userId, channel },
      select: { id: true },
    });
    return created.id;
  }

  async findRecentConversation(
    userId: number,
    channel: ConversationChannel,
    since: Date,
  ): Promise<number | null> {
    const row = await this.prisma.assistantConversation.findFirst({
      where: { userId, channel, lastMessageAt: { gte: since } },
      select: { id: true },
      orderBy: [{ lastMessageAt: 'desc' }, { id: 'desc' }],
    });
    return row?.id ?? null;
  }

  async deleteIdleConversations(
    userId: number,
    idleBefore: Date,
  ): Promise<number> {
    const deleted = await this.prisma.assistantConversation.deleteMany({
      where: { userId, lastMessageAt: { lt: idleBefore } },
    });
    return deleted.count;
  }

  async deleteAllIdleConversations(idleBefore: Date): Promise<number> {
    const deleted = await this.prisma.assistantConversation.deleteMany({
      where: { lastMessageAt: { lt: idleBefore } },
    });
    return deleted.count;
  }

  async findConversation(
    userId: number,
    conversationId: number,
  ): Promise<ConversationDetail | null> {
    const row = await this.prisma.assistantConversation.findFirst({
      where: { id: conversationId, userId },
      select: {
        ...SUMMARY_FIELDS,
        messages: { select: MESSAGE_FIELDS, orderBy: { id: 'asc' } },
      },
    });
    return row && { ...row, messages: row.messages.map(toConversationMessage) };
  }

  async deleteConversation(
    userId: number,
    conversationId: number,
  ): Promise<boolean> {
    const deleted = await this.prisma.assistantConversation.deleteMany({
      where: { id: conversationId, userId },
    });
    return deleted.count > 0;
  }

  async addQuestion(
    conversationId: number,
    question: { content: string; title: string; at: Date },
  ): Promise<void> {
    const { content, title, at } = question;
    await this.prisma.$transaction([
      this.prisma.assistantMessage.create({
        data: { conversationId, role: 'USER', content, createdAt: at },
      }),
      this.prisma.assistantConversation.update({
        where: { id: conversationId },
        data: { lastMessageAt: at },
      }),
      this.prisma.assistantConversation.updateMany({
        where: { id: conversationId, title: null },
        data: { title },
      }),
    ]);
  }

  async addAnswer(
    conversationId: number,
    answer: SavedAnswer & { at: Date },
  ): Promise<number> {
    const [message] = await this.prisma.$transaction([
      this.prisma.assistantMessage.create({
        data: answerRow(conversationId, answer),
        select: { id: true },
      }),
      this.prisma.assistantConversation.update({
        where: { id: conversationId },
        data: { lastMessageAt: answer.at },
      }),
    ]);
    return message.id;
  }

  async startRunExclusive(
    run: NewRun & { startedAt: Date },
    since: Date,
    guard: (runs: RecentRun[]) => void,
  ): Promise<number> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ASSISTANT_RUN_LOCK}, ${run.userId})`;
      const runs = await tx.assistantRun.findMany({
        where: { userId: run.userId, startedAt: { gte: since } },
        select: QUOTA_FIELDS,
      });
      guard(runs);
      const created = await tx.assistantRun.create({
        data: run,
        select: { id: true },
      });
      return created.id;
    });
  }

  async finishRun(runId: number, run: FinishedRun): Promise<void> {
    await this.prisma.assistantRun.update({
      where: { id: runId },
      data: { ...run, toolCalls: run.toolCalls as Prisma.InputJsonValue },
    });
  }

  async failRunning(at: Date): Promise<number> {
    const failed = await this.prisma.assistantRun.updateMany({
      where: { status: 'RUNNING' },
      data: { status: 'FAILED', finishedAt: at },
    });
    return failed.count;
  }

  async addSteps(runId: number, steps: RunStepRecord[]): Promise<void> {
    if (steps.length === 0) return;
    await this.prisma.assistantRunStep.createMany({
      data: steps.map((step) => stepRow(runId, step)),
    });
  }

  async findAnswerMessage(
    userId: number,
    messageId: number,
  ): Promise<StoredAnswer | null> {
    const row = await this.prisma.assistantMessage.findFirst({
      where: { id: messageId, role: 'ASSISTANT', conversation: { userId } },
      select: ANSWER_FIELDS,
    });
    if (!row) return null;
    const unverified = toStrings(row.unverified);
    return { ...row, cards: toCards(row.cards), unverified };
  }

  async findStep(
    runId: number,
    stepIndex: number,
  ): Promise<RunStepRecord | null> {
    const row = await this.prisma.assistantRunStep.findUnique({
      where: { runId_index: { runId, index: stepIndex } },
      select: STEP_FIELDS,
    });
    return row && toStep(row);
  }

  async listTrace(
    userId: number,
    messageId: number,
  ): Promise<TraceView | null> {
    const message = await this.prisma.assistantMessage.findFirst({
      where: { id: messageId, conversation: { userId } },
      select: { runId: true, run: { select: TRACE_RUN_FIELDS } },
    });
    if (!message) return null;
    if (message.runId === null) return { run: null, steps: [] };
    const steps = await this.prisma.assistantRunStep.findMany({
      where: { runId: message.runId },
      select: STEP_FIELDS,
      orderBy: { index: 'asc' },
    });
    return { run: message.run, steps: steps.map(toStep) };
  }

  async deleteStepsBefore(before: Date): Promise<number> {
    const deleted = await this.prisma.assistantRunStep.deleteMany({
      where: { run: { startedAt: { lt: before } } },
    });
    return deleted.count;
  }
}
