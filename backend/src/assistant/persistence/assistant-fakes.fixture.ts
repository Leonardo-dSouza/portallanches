import type {
  FinishedRun,
  NewRun,
  RecentRun,
  RunStatus,
  RunStepRecord,
  TraceView,
} from '../contracts/assistant-run.js';
import type {
  ConversationChannel,
  ConversationDetail,
  ConversationMessage,
  ConversationSummary,
  MessageRole,
  SavedAnswer,
  StoredAnswer,
} from '../contracts/conversation.js';
import type { AssistantRepository } from './assistant-repository.js';

type StoredConversation = ConversationSummary & {
  userId: number;
  messages: ConversationMessage[];
};

/** Execução guardada: o que abriu e, depois de fechada, o fecho. */
export type StoredRun = NewRun & {
  id: number;
  status: RunStatus;
  startedAt: Date;
  finished?: FinishedRun;
};

type SeedConversation = Partial<Omit<StoredConversation, 'id' | 'messages'>> & {
  userId: number;
};

const NOT_FINISHED = {
  durationMs: null,
  inputTokens: 0,
  outputTokens: 0,
  cachedTokens: 0,
  costMicroUsd: 0,
  unverifiedCount: 0,
};

function traceRunOf(run: StoredRun): NonNullable<TraceView['run']> {
  const { model, provider, status } = run;
  const totals = run.finished ?? NOT_FINISHED;
  return {
    model,
    provider,
    status,
    durationMs: totals.durationMs,
    inputTokens: totals.inputTokens,
    outputTokens: totals.outputTokens,
    cachedTokens: totals.cachedTokens,
    costMicroUsd: totals.costMicroUsd,
    unverifiedCount: totals.unverifiedCount,
  };
}

/** Repositório em memória das tabelas `assistant_*`, com os mesmos filtros por dono do Prisma. */
export class FakeAssistantRepository implements AssistantRepository {
  private conversations: StoredConversation[] = [];
  private nextId = 1;
  readonly runs: StoredRun[] = [];
  /** Original do modelo por id de mensagem, quando a resposta foi trocada. */
  readonly originals = new Map<number, string | null>();
  /** Passos do rastro por id de execução. */
  readonly steps = new Map<number, RunStepRecord[]>();

  constructor(private readonly clock: () => Date) {}

  seed(conversation: SeedConversation): StoredConversation {
    const stored: StoredConversation = {
      id: this.nextId++,
      title: null,
      channel: 'TAB',
      lastMessageAt: this.clock(),
      messages: [],
      ...conversation,
    };
    this.conversations.push(stored);
    return stored;
  }

  addMessage(
    conversationId: number,
    role: MessageRole,
    content: string,
    extra: Partial<Omit<ConversationMessage, 'id' | 'role' | 'content'>> = {},
  ): number {
    const id = this.nextId++;
    const conversation = this.byId(conversationId);
    conversation?.messages.push({
      id,
      role,
      content,
      sources: [],
      cards: [],
      unverified: [],
      runId: null,
      refineOf: null,
      createdAt: this.clock(),
      ...extra,
    });
    if (conversation) conversation.lastMessageAt = this.clock();
    return id;
  }

  /** Execução já existente (outra aba respondendo, perguntas anteriores do dia). */
  seedRun(run: Partial<StoredRun> & { userId: number }): StoredRun {
    const stored: StoredRun = {
      id: this.nextId++,
      conversationId: 0,
      provider: 'fake',
      model: 'fake-model',
      status: 'COMPLETED',
      startedAt: this.clock(),
      ...run,
    };
    this.runs.push(stored);
    return stored;
  }

  private byId(conversationId: number): StoredConversation | undefined {
    return this.conversations.find((item) => item.id === conversationId);
  }

  conversationIds(): number[] {
    return this.conversations.map((item) => item.id);
  }

  async listConversations(userId: number): Promise<ConversationSummary[]> {
    return this.conversations
      .filter((item) => item.userId === userId)
      .sort((a, b) => b.lastMessageAt.getTime() - a.lastMessageAt.getTime())
      .map(({ id, title, channel, lastMessageAt }) => ({
        id,
        title,
        channel,
        lastMessageAt,
      }));
  }

  async createConversation(
    userId: number,
    channel: ConversationChannel,
  ): Promise<number> {
    return this.seed({ userId, channel }).id;
  }

  async findRecentConversation(
    userId: number,
    channel: ConversationChannel,
    since: Date,
  ): Promise<number | null> {
    const own = (await this.listConversations(userId)).find(
      (item) => item.channel === channel && item.lastMessageAt >= since,
    );
    return own?.id ?? null;
  }

  async deleteIdleConversations(
    userId: number,
    idleBefore: Date,
  ): Promise<number> {
    const idle = (item: StoredConversation) =>
      item.userId === userId && item.lastMessageAt < idleBefore;
    return this.removeWhere(idle);
  }

  async deleteAllIdleConversations(idleBefore: Date): Promise<number> {
    return this.removeWhere((item) => item.lastMessageAt < idleBefore);
  }

  async findConversation(
    userId: number,
    conversationId: number,
  ): Promise<ConversationDetail | null> {
    const found = this.conversations.find(
      (item) => item.id === conversationId && item.userId === userId,
    );
    if (!found) return null;
    const { userId: _owner, messages, ...summary } = found;
    return { ...summary, messages: [...messages] };
  }

  async deleteConversation(
    userId: number,
    conversationId: number,
  ): Promise<boolean> {
    const owned = (item: StoredConversation) =>
      item.id === conversationId && item.userId === userId;
    return (await this.removeWhere(owned)) > 0;
  }

  async addQuestion(
    conversationId: number,
    question: { content: string; title: string; at: Date },
  ): Promise<void> {
    this.addMessage(conversationId, 'USER', question.content);
    const conversation = this.byId(conversationId);
    if (conversation && conversation.title === null) {
      conversation.title = question.title;
    }
  }

  async addAnswer(
    conversationId: number,
    answer: SavedAnswer & { at: Date },
  ): Promise<number> {
    const { content, originalContent, at, ...saved } = answer;
    const extra = { ...saved, createdAt: at };
    const id = this.addMessage(conversationId, 'ASSISTANT', content, extra);
    this.originals.set(id, originalContent);
    return id;
  }

  /** Como a trava do banco: em JS o trecho síncrono entre ler e gravar não intercala com outra pergunta. */
  async startRunExclusive(
    run: NewRun & { startedAt: Date },
    since: Date,
    guard: (runs: RecentRun[]) => void,
  ): Promise<number> {
    const runs = this.runs.filter(
      (item) => item.userId === run.userId && item.startedAt >= since,
    );
    guard(
      runs.map(({ status, startedAt, provider }) => ({
        status,
        startedAt,
        provider,
      })),
    );
    return this.seedRun({ ...run, status: 'RUNNING' }).id;
  }

  async finishRun(runId: number, finished: FinishedRun): Promise<void> {
    const run = this.runs.find((item) => item.id === runId);
    if (!run) return;
    run.status = finished.status;
    run.finished = finished;
  }

  async failRunning(_at: Date): Promise<number> {
    const open = this.runs.filter((run) => run.status === 'RUNNING');
    for (const run of open) run.status = 'FAILED';
    return open.length;
  }

  async addSteps(runId: number, steps: RunStepRecord[]): Promise<void> {
    this.steps.set(runId, [...(this.steps.get(runId) ?? []), ...steps]);
  }

  private ownedMessage(userId: number, messageId: number) {
    const conversation = this.conversations.find(
      (item) =>
        item.userId === userId &&
        item.messages.some((message) => message.id === messageId),
    );
    const message = conversation?.messages.find(
      (item) => item.id === messageId,
    );
    return conversation && message ? { conversation, message } : null;
  }

  async findAnswerMessage(
    userId: number,
    messageId: number,
  ): Promise<StoredAnswer | null> {
    const owned = this.ownedMessage(userId, messageId);
    if (!owned || owned.message.role !== 'ASSISTANT') return null;
    const { id, content, cards, unverified, runId } = owned.message;
    const conversationId = owned.conversation.id;
    return { id, conversationId, content, cards, unverified, runId };
  }

  async findStep(
    runId: number,
    stepIndex: number,
  ): Promise<RunStepRecord | null> {
    const steps = this.steps.get(runId) ?? [];
    return steps.find((step) => step.index === stepIndex) ?? null;
  }

  async listTrace(
    userId: number,
    messageId: number,
  ): Promise<TraceView | null> {
    const owned = this.ownedMessage(userId, messageId);
    if (!owned) return null;
    const run = this.runs.find((item) => item.id === owned.message.runId);
    if (!run) return { run: null, steps: [] };
    const steps = [...(this.steps.get(run.id) ?? [])].sort(
      (a, b) => a.index - b.index,
    );
    return { run: traceRunOf(run), steps };
  }

  async deleteStepsBefore(before: Date): Promise<number> {
    const old = this.runs.filter((run) => run.startedAt < before);
    const removed = old.reduce(
      (sum, run) => sum + (this.steps.get(run.id)?.length ?? 0),
      0,
    );
    for (const run of old) this.steps.delete(run.id);
    return removed;
  }

  private async removeWhere(
    matches: (item: StoredConversation) => boolean,
  ): Promise<number> {
    const before = this.conversations.length;
    this.conversations = this.conversations.filter((item) => !matches(item));
    return before - this.conversations.length;
  }
}
