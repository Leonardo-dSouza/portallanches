import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { type Prisma, PrismaClient } from '../../generated/prisma/client.js';
import type { NfceInvoice } from '../../nfce/nfce-invoice.js';
import { DATABASE_CLIENT } from '../../prisma/prisma.service.js';
import type { DraftChoices, InvoiceDraft } from '../domain/draft-choices.js';
import { readDraftJson } from './draft-json.js';
import type { InvoiceDraftRepository } from './invoice-draft-repository.js';

const toJson = (value: NfceInvoice | DraftChoices): Prisma.InputJsonValue =>
  JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;

@Injectable()
export class PrismaInvoiceDraftRepository implements InvoiceDraftRepository {
  constructor(@Inject(DATABASE_CLIENT) private readonly prisma: PrismaClient) {}

  // Um comando só, pulando a repetida: duas fotos da mesma nota ao mesmo tempo abrem uma.
  async add(
    userId: number,
    invoice: NfceInvoice,
    choices: DraftChoices,
  ): Promise<'added' | 'already_open'> {
    const { count } = await this.prisma.invoiceDraft.createMany({
      data: [
        {
          userId,
          accessKey: invoice.accessKey,
          invoice: toJson(invoice),
          choices: toJson(choices),
        },
      ],
      skipDuplicates: true,
    });
    return count === 1 ? 'added' : 'already_open';
  }

  async current(userId: number): Promise<InvoiceDraft | null> {
    const row = await this.prisma.invoiceDraft.findFirst({
      where: { userId, status: 'OPEN' },
      orderBy: { id: 'asc' },
    });
    if (!row) return null;
    const stored = readDraftJson(row.invoice, row.choices);
    if (stored) return { id: row.id, userId, ...stored, version: row.version };
    await this.remove(row.id);
    return this.current(userId);
  }

  openCount(userId: number): Promise<number> {
    return this.prisma.invoiceDraft.count({
      where: { userId, status: 'OPEN' },
    });
  }

  async saveChoices(
    draft: InvoiceDraft,
    choices: DraftChoices,
  ): Promise<InvoiceDraft> {
    const { count } = await this.prisma.invoiceDraft.updateMany({
      where: { id: draft.id, version: draft.version, status: 'OPEN' },
      data: { choices: toJson(choices), version: { increment: 1 } },
    });
    if (count === 1) return { ...draft, choices, version: draft.version + 1 };
    throw new ConflictException(
      `A nota mudou enquanto era corrigida: recebida a versão ${draft.version} do rascunho ${draft.id}, esperada a atual. Mande a correção de novo`,
    );
  }

  // Conferir e reservar é um UPDATE só: o banco deixa passar uma confirmação.
  async claim(id: number, version: number): Promise<boolean> {
    const { count } = await this.prisma.invoiceDraft.updateMany({
      where: { id, version, status: 'OPEN' },
      data: { status: 'SAVING' },
    });
    return count === 1;
  }

  async release(id: number): Promise<void> {
    await this.prisma.invoiceDraft.updateMany({
      where: { id, status: 'SAVING' },
      data: { status: 'OPEN' },
    });
  }

  async remove(id: number): Promise<void> {
    await this.prisma.invoiceDraft.deleteMany({ where: { id } });
  }

  async finishIn(tx: Prisma.TransactionClient, id: number): Promise<void> {
    const { count } = await tx.invoiceDraft.deleteMany({
      where: { id, status: 'SAVING' },
    });
    if (count === 1) return;
    throw new ConflictException(
      `A nota foi encerrada durante a gravação: recebido o rascunho ${id}, esperado um reservado. Nada foi gravado`,
    );
  }

  async releaseAll(): Promise<void> {
    await this.prisma.invoiceDraft.updateMany({
      where: { status: 'SAVING' },
      data: { status: 'OPEN' },
    });
  }

  async deleteIdleSince(before: Date): Promise<number> {
    const { count } = await this.prisma.invoiceDraft.deleteMany({
      where: { status: 'OPEN', updatedAt: { lt: before } },
    });
    return count;
  }
}
