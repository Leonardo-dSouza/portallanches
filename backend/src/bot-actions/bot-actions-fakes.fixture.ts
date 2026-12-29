import type { Prisma } from '../generated/prisma/client.js';
import type {
  ActionDraft,
  DraftLine,
  ExpenseDetails,
  StoredDraft,
} from './domain/expense-draft.js';
import {
  DraftTaken,
  type ActionDraftRepository,
} from './persistence/action-draft-repository.js';

export const lineOf = (change: Partial<DraftLine> = {}): DraftLine => ({
  typed: 'gelo',
  name: 'gelo',
  supply: null,
  settled: true,
  quantity: null,
  packageName: null,
  amount: null,
  ...change,
});

/** Um gasto simples completo: gelo, R$ 20,00, no Mercado Exemplo. */
export const detailsOf = (
  change: Partial<ExpenseDetails> = {},
): ExpenseDetails => ({
  lines: [lineOf()],
  amount: '20.00',
  amountIs: 'full',
  discount: null,
  place: 'Mercado Exemplo',
  placeSettled: true,
  expenseTypeId: 3,
  businessDate: '2026-09-22',
  nightClosed: false,
  summarized: true,
  asked: null,
  ...change,
});

type DraftRow = StoredDraft & { touchedAt: Date };

/** Rascunhos em memória, com a mesma regra de versão e estado do banco. */
export class FakeActionDrafts implements ActionDraftRepository {
  rows: DraftRow[] = [];

  constructor(private readonly now: () => Date) {}

  async add(userId: number, details: ExpenseDetails): Promise<ActionDraft> {
    const draft = { id: this.rows.length + 1, userId, version: 1, details };
    const touchedAt = this.now();
    this.rows.push({ ...draft, status: 'OPEN', resultText: null, touchedAt });
    return draft;
  }

  async find(userId: number, id: number): Promise<StoredDraft | null> {
    const row = this.rows.find((r) => r.id === id && r.userId === userId);
    // Cópia, como o banco: quem leu não vê a mudança que veio depois.
    return row ? { ...row } : null;
  }

  async listOpen(userId: number): Promise<ActionDraft[]> {
    return this.rows
      .filter((r) => r.userId === userId && r.status === 'OPEN')
      .map(({ id, version, details }) => ({ id, userId, version, details }));
  }

  async save(
    draft: ActionDraft,
    details: ExpenseDetails,
  ): Promise<ActionDraft> {
    const version = draft.version + 1;
    Object.assign(this.openRow(draft), { details, version });
    return { ...draft, details, version };
  }

  async wait(
    draft: ActionDraft,
    asked: ExpenseDetails['asked'],
  ): Promise<void> {
    const row = this.rows.find((r) => this.isOpenAt(r, draft));
    if (row) row.details = { ...draft.details, asked };
  }

  async finishIn(
    _tx: Prisma.TransactionClient,
    draft: ActionDraft,
    resultText: string,
  ): Promise<void> {
    Object.assign(this.openRow(draft), { status: 'DONE', resultText });
  }

  async cancel(draft: ActionDraft): Promise<boolean> {
    const row = this.rows.find((r) => this.isOpenAt(r, draft));
    if (row) row.status = 'CANCELED';
    return row !== undefined;
  }

  async purge({ idle, closed }: { idle: Date; closed: Date }): Promise<void> {
    this.rows = this.rows.filter(
      (r) => r.touchedAt >= (r.status === 'OPEN' ? idle : closed),
    );
  }

  private isOpenAt(row: DraftRow, { id, version }: ActionDraft): boolean {
    return row.id === id && row.version === version && row.status === 'OPEN';
  }

  private openRow(draft: ActionDraft): DraftRow {
    const row = this.rows.find((r) => this.isOpenAt(r, draft));
    if (!row) throw new DraftTaken(draft);
    row.touchedAt = this.now();
    return row;
  }
}
