import { Inject, Injectable } from '@nestjs/common';
import { PrismaClient } from '../../generated/prisma/client.js';
import { DATABASE_CLIENT } from '../../prisma/prisma.service.js';
import type {
  NewWhatsappMessage,
  PendingMessage,
  WhatsappMessageRepository,
} from './whatsapp-message-repository.js';

const PENDING_FIELDS = {
  id: true,
  userId: true,
  phone: true,
  sentCount: true,
  sentAt: true,
} as const;

@Injectable()
export class PrismaWhatsappMessageRepository implements WhatsappMessageRepository {
  constructor(@Inject(DATABASE_CLIENT) private readonly prisma: PrismaClient) {}

  // Gravar pulando a repetida é um comando só: duas entregas da mesma mensagem ao mesmo tempo não passam juntas.
  async record(message: NewWhatsappMessage): Promise<number | null> {
    const inserted = await this.prisma.whatsappMessage.createManyAndReturn({
      data: [message],
      skipDuplicates: true,
      select: { id: true },
    });
    return inserted.at(0)?.id ?? null;
  }

  async addSent(id: number): Promise<void> {
    await this.prisma.whatsappMessage.update({
      where: { id },
      data: { sentCount: { increment: 1 } },
    });
  }

  async attachAnswer(
    id: number,
    answerMessageId: number | null,
  ): Promise<void> {
    await this.prisma.whatsappMessage.update({
      where: { id },
      data: { answerMessageId },
    });
  }

  async finish(
    id: number,
    result: { status: 'ANSWERED' | 'FAILED'; at: Date },
  ): Promise<void> {
    await this.prisma.whatsappMessage.update({
      where: { id },
      data: { status: result.status, finishedAt: result.at },
    });
  }

  async lastAnswerId(userId: number, phone: string): Promise<number | null> {
    const last = await this.prisma.whatsappMessage.findFirst({
      where: { userId, phone, answerMessageId: { not: null } },
      orderBy: { id: 'desc' },
      select: { answerMessageId: true },
    });
    return last?.answerMessageId ?? null;
  }

  async sentSince(since: Date): Promise<number> {
    const total = await this.prisma.whatsappMessage.aggregate({
      where: { receivedAt: { gte: since } },
      _sum: { sentCount: true },
    });
    return total._sum.sentCount ?? 0;
  }

  failPending(at: Date): Promise<PendingMessage[]> {
    return this.prisma.whatsappMessage.updateManyAndReturn({
      where: { status: 'RECEIVED' },
      data: { status: 'FAILED', finishedAt: at },
      select: PENDING_FIELDS,
    });
  }

  async deleteBefore(before: Date): Promise<number> {
    const deleted = await this.prisma.whatsappMessage.deleteMany({
      where: { receivedAt: { lt: before } },
    });
    return deleted.count;
  }
}
