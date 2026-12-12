import type {
  ConversationDetail,
  ConversationMessage,
  ConversationSummary,
  MessageRole,
} from '../contracts/conversation.js';
import type { AssistantRepository } from './assistant-repository.js';

type StoredConversation = ConversationSummary & {
  userId: number;
  messages: ConversationMessage[];
};

type SeedConversation = Partial<Omit<StoredConversation, 'id' | 'messages'>> & {
  userId: number;
};

/** Repositório em memória das tabelas `assistant_*`, com os mesmos filtros por dono do Prisma. */
export class FakeAssistantRepository implements AssistantRepository {
  private conversations: StoredConversation[] = [];
  private nextId = 1;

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

  addMessage(conversationId: number, role: MessageRole, content: string): void {
    const conversation = this.conversations.find(
      (item) => item.id === conversationId,
    );
    conversation?.messages.push({
      id: this.nextId++,
      role,
      content,
      sources: [],
      createdAt: this.clock(),
    });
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

  private async removeWhere(
    matches: (item: StoredConversation) => boolean,
  ): Promise<number> {
    const before = this.conversations.length;
    this.conversations = this.conversations.filter((item) => !matches(item));
    return before - this.conversations.length;
  }
}
