import { Inject, Injectable } from '@nestjs/common';
import { type Prisma, PrismaClient } from '../../generated/prisma/client.js';
import { DATABASE_CLIENT } from '../../prisma/prisma.service.js';
import type {
  ActionDraft,
  ExpenseDetails,
  StoredDraft,
} from '../domain/expense-draft.js';
import {
  DraftTaken,
  type ActionDraftRepository,
} from './action-draft-repository.js';
import { readDetails } from './draft-json.js';

const EXPENSE = 'expense';

const toJson = (details: ExpenseDetails): Prisma.InputJsonValue =>
  JSON.parse(JSON.stringify(details)) as Prisma.InputJsonValue;

type DraftRow = Prisma.BotActionDraftGetPayload<object>;

/** Nulo: gravado por outra versão do bot, num formato que esta não lê. */
function toStored(row: DraftRow): StoredDraft | null {
  const details = row.kind === EXPENSE ? readDetails(row.details) : null;
  if (!details) return null;
  const { id, userId, version, status, resultText } = row;
  return { id, userId, version, status, resultText, details };
}

const openAt = ({ id, version }: ActionDraft) =>
  ({ id, version, status: 'OPEN' }) as const;

@Injectable()
export class PrismaActionDraftRepository implements ActionDraftRepository {
  constructor(@Inject(DATABASE_CLIENT) private readonly prisma: PrismaClient) {}

  async add(userId: number, details: ExpenseDetails): Promise<ActionDraft> {
    const { id, version } = await this.prisma.botActionDraft.create({
      data: { userId, kind: EXPENSE, details: toJson(details) },
      select: { id: true, version: true },
    });
    return { id, userId, version, details };
  }

  async find(userId: number, id: number): Promise<StoredDraft | null> {
    const row = await this.prisma.botActionDraft.findFirst({
      where: { id, userId },
    });
    return row && toStored(row);
  }

  async listOpen(userId: number): Promise<ActionDraft[]> {
    const rows = await this.prisma.botActionDraft.findMany({
      where: { userId, status: 'OPEN' },
      orderBy: { id: 'asc' },
    });
    return rows.flatMap((row) => toStored(row) ?? []);
  }

  async save(
    draft: ActionDraft,
    details: ExpenseDetails,
  ): Promise<ActionDraft> {
    const { count } = await this.prisma.botActionDraft.updateMany({
      where: openAt(draft),
      data: { details: toJson(details), version: { increment: 1 } },
    });
    if (count === 0) throw new DraftTaken(draft);
    return { ...draft, details, version: draft.version + 1 };
  }

  async wait(
    draft: ActionDraft,
    asked: ExpenseDetails['asked'],
  ): Promise<void> {
    await this.prisma.botActionDraft.updateMany({
      where: openAt(draft),
      data: { details: toJson({ ...draft.details, asked }) },
    });
  }

  // Conferir e encerrar é um UPDATE só, na transação do gasto: o segundo toque espera o primeiro acabar, não acha
  // mais o rascunho aberto e desfaz o próprio gasto. Não há estado "gravando" para recuperar depois de uma queda.
  async finishIn(
    tx: Prisma.TransactionClient,
    draft: ActionDraft,
    resultText: string,
  ): Promise<void> {
    const { count } = await tx.botActionDraft.updateMany({
      where: openAt(draft),
      data: { status: 'DONE', resultText },
    });
    if (count === 0) throw new DraftTaken(draft);
  }

  async cancel(draft: ActionDraft): Promise<boolean> {
    const { count } = await this.prisma.botActionDraft.updateMany({
      where: openAt(draft),
      data: { status: 'CANCELED' },
    });
    return count === 1;
  }

  async purge({ idle, closed }: { idle: Date; closed: Date }): Promise<void> {
    await this.prisma.botActionDraft.deleteMany({
      where: {
        OR: [
          { status: 'OPEN', updatedAt: { lt: idle } },
          { status: { not: 'OPEN' }, updatedAt: { lt: closed } },
        ],
      },
    });
  }
}
