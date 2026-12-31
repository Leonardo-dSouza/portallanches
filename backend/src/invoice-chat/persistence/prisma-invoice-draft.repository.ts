import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { type Prisma, PrismaClient } from '../../generated/prisma/client.js';
import type { PurchaseDocument } from '../../nfce/nfce-invoice.js';
import { isSameDocument } from '../domain/same-document.js';
import { DATABASE_CLIENT } from '../../prisma/prisma.service.js';
import type { DraftChoices, InvoiceDraft } from '../domain/draft-choices.js';
import { readDraftJson } from './draft-json.js';
import type { InvoiceDraftRepository } from './invoice-draft-repository.js';

const toJson = (
  value: PurchaseDocument | DraftChoices,
): Prisma.InputJsonValue =>
  JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;

const draftRow = (
  userId: number,
  invoice: PurchaseDocument,
  choices: DraftChoices,
) => ({
  userId,
  accessKey: invoice.accessKey,
  invoice: toJson(invoice),
  choices: toJson(choices),
});

@Injectable()
export class PrismaInvoiceDraftRepository implements InvoiceDraftRepository {
  constructor(@Inject(DATABASE_CLIENT) private readonly prisma: PrismaClient) {}

  // Nota: um comando só, pulando a chave repetida. Duas fotos da mesma ao mesmo tempo abrem uma.
  async add(
    userId: number,
    invoice: PurchaseDocument,
    choices: DraftChoices,
  ): Promise<'added' | 'already_open'> {
    const draft = draftRow(userId, invoice, choices);
    if (invoice.accessKey === null) return this.addReceipt(draft, invoice);
    const { count } = await this.prisma.invoiceDraft.createMany({
      data: [draft],
      skipDuplicates: true,
    });
    return count === 1 ? 'added' : 'already_open';
  }

  // O cupom não tem chave para o banco comparar: a trava na pessoa põe duas fotos dele em fila.
  private addReceipt(
    draft: ReturnType<typeof draftRow>,
    receipt: PurchaseDocument,
  ): Promise<'added' | 'already_open'> {
    const { userId } = draft;
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
      const rows = await tx.invoiceDraft.findMany({
        where: { userId, accessKey: null },
        select: { invoice: true, choices: true },
      });
      const isOpen = rows.some((row) => {
        const stored = readDraftJson(row.invoice, row.choices);
        return stored !== null && isSameDocument(stored.invoice, receipt);
      });
      if (isOpen) return 'already_open';
      await tx.invoiceDraft.create({ data: draft });
      return 'added';
    });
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
