import { Inject, Injectable } from '@nestjs/common';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { DATABASE_CLIENT } from '../../prisma/prisma.service.js';
import type {
  ConversationDetail,
  ConversationMessage,
  ConversationSummary,
  MessageRole,
  MessageSource,
} from '../contracts/conversation.js';
import type { AssistantRepository } from './assistant-repository.js';

type MessageRow = {
  id: number;
  role: MessageRole;
  content: string;
  sources: unknown;
  createdAt: Date;
};

const SUMMARY_FIELDS = { id: true, title: true, lastMessageAt: true } as const;
const MESSAGE_FIELDS = {
  id: true,
  role: true,
  content: true,
  sources: true,
  createdAt: true,
} as const;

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

/**
 * Linha de `assistant_messages` → mensagem da conversa, com as fontes conferidas.
 *
 * @example toConversationMessage(row).sources // [{ tool: 'GetSalesSummaryTool', label: 'Vendas' }]
 */
export function toConversationMessage(row: MessageRow): ConversationMessage {
  return { ...row, sources: toSources(row.sources) };
}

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

  async createConversation(userId: number): Promise<number> {
    const created = await this.prisma.assistantConversation.create({
      data: { userId },
      select: { id: true },
    });
    return created.id;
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
}
