import type {
  FinishedRun,
  NewRun,
  RecentRun,
  RunStatus,
} from '../contracts/assistant-run.js';
import type {
  ConversationDetail,
  ConversationMessage,
  ConversationSummary,
  MessageRole,
  SavedAnswer,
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

/** Repositório em memória das tabelas `assistant_*`, com os mesmos filtros por dono do Prisma. */
export class FakeAssistantRepository implements AssistantRepository {
  private conversations: StoredConversation[] = [];
  private nextId = 1;
  readonly runs: StoredRun[] = [];
  /** Original do modelo por id de mensagem, quando a resposta foi trocada. */
  readonly originals = new Map<number, string | null>();

  constructor(private readonly clock: () => Date) {}

  seed(conversation: SeedConversation): StoredConversation {
    const stored: StoredConversation = {
      id: this.nextId++,
      title: null,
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
    sources: ConversationMessage['sources'] = [],
  ): number {
    const id = this.nextId++;
    const conversation = this.byId(conversationId);
    conversation?.messages.push({
      id,
      role,
      content,
      sources,
      createdAt: this.clock(),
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
      .map(({ id, title, lastMessageAt }) => ({ id, title, lastMessageAt }));
  }

  async createConversation(userId: number): Promise<number> {
    return this.seed({ userId }).id;
  }

  async deleteIdleConversations(
    userId: number,
    idleBefore: Date,
  ): Promise<number> {
    const idle = (item: StoredConversation) =>
      item.userId === userId && item.lastMessageAt < idleBefore;
    return this.removeWhere(idle);
  }

  async findConversation(
    userId: number,
    conversationId: number,
  ): Promise<ConversationDetail | null> {
    const found = this.conversations.find(
      (item) => item.id === conversationId && item.userId === userId,
    );
    if (!found) return null;
    const { id, title, lastMessageAt, messages } = found;
    return { id, title, lastMessageAt, messages: [...messages] };
  }

  async deleteConversation(
    userId: number,
    conversationId: number,
  ): Promise<boolean> {
    const owned = (item: StoredConversation) =>
      item.id === conversationId && item.userId === userId;
    return (await this.removeWhere(owned)) > 0;
  }

  async listRunsSince(userId: number, since: Date): Promise<RecentRun[]> {
    return this.runs
      .filter((run) => run.userId === userId && run.startedAt >= since)
      .map(({ status, startedAt }) => ({ status, startedAt }));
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
    const { content, sources, originalContent } = answer;
    const id = this.addMessage(conversationId, 'ASSISTANT', content, sources);
    this.originals.set(id, originalContent);
    return id;
  }

  async startRun(run: NewRun & { startedAt: Date }): Promise<number> {
    return this.seedRun({ ...run, status: 'RUNNING' }).id;
  }

  async finishRun(runId: number, finished: FinishedRun): Promise<void> {
    const run = this.runs.find((item) => item.id === runId);
    if (!run) return;
    run.status = finished.status;
    run.finished = finished;
  }

  private async removeWhere(
    matches: (item: StoredConversation) => boolean,
  ): Promise<number> {
    const before = this.conversations.length;
    this.conversations = this.conversations.filter((item) => !matches(item));
    return before - this.conversations.length;
  }
}
