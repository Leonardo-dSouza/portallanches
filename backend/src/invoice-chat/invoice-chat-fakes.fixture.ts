import {
  buildInvoiceReader,
  FakeClosingLookup,
  FakeExpenseRepository,
  FakeExpenseTypeRepository,
} from '../expenses/expense-fakes.fixture.js';
import { ExpenseInvoiceService } from '../expenses/expense-invoice.service.js';
import { ExpenseTypeService } from '../expenses/expense-type.service.js';
import { ExpenseService } from '../expenses/expense.service.js';
import { InvoiceExpenseEntryService } from '../expenses/invoice-expense-entry.service.js';
import { FakeNfcePageSource } from '../nfce/nfce-fakes.fixture.js';
import { NfceReaderService } from '../nfce/nfce-reader.service.js';
import { PatientNfceReader } from '../nfce/patient-nfce-reader.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { DraftChoices, InvoiceDraft } from './domain/draft-choices.js';
import type { InvoiceChatLogEntry } from './invoice-chat-log.js';
import { InvoiceChatService } from './invoice-chat.service.js';
import { InvoiceIntakeService } from './invoice-intake.service.js';
import { InvoiceViewService } from './invoice-view.service.js';
import { SaveInvoiceService } from './save-invoice.service.js';
import type { InvoiceDraftRepository } from './persistence/invoice-draft-repository.js';
import type { QrReader } from './qr/qr-reader.js';
import { nfcePageHtml, SAVED_PAGE } from '../nfce/nfce-page.fixture.js';
import type { NfceInvoice } from '../nfce/nfce-invoice.js';
import { readSavedNfcePage } from '../nfce/nfce-saved-page.js';

export const SAMPLE_KEY = '35261011222333000181650010000012341123456780';

/** A nota de exemplo: 1. Bacon 49,24; 2. Ref cola 41,88; 3. Caixa térmica 1.234,50; desconto 5,62. */
export const sampleInvoice = (
  change: Partial<NfceInvoice> = {},
): NfceInvoice => ({
  ...readSavedNfcePage(nfcePageHtml(SAVED_PAGE)),
  ...change,
});

export const choicesOf = (
  change: Partial<DraftChoices> = {},
): DraftChoices => ({
  outsidePositions: [],
  itemDiscounts: [],
  excludedStock: [],
  links: [],
  expenseTypeId: 3,
  description: 'Mercado Exemplo',
  businessDate: '2026-12-23',
  ...change,
});

/** Leitor de foto que devolve a chave combinada e guarda as fotos. */
export class FakeQrReader implements QrReader {
  readonly photos: Uint8Array[] = [];
  constructor(public key: string | null) {}

  async readKey(jpeg: Uint8Array): Promise<string | null> {
    this.photos.push(jpeg);
    return this.key;
  }
}

/** Rascunhos em memória, com a mesma regra de versão e estado do banco. */
export class FakeInvoiceDrafts implements InvoiceDraftRepository {
  rows: (InvoiceDraft & { status: 'OPEN' | 'SAVING'; touchedAt: Date })[] = [];
  readonly idleCutoffs: Date[] = [];
  private nextId = 1;

  constructor(private readonly now: () => Date) {}

  async add(userId: number, invoice: NfceInvoice, choices: DraftChoices) {
    const repeated = this.rows.some(
      (row) =>
        row.userId === userId && row.invoice.accessKey === invoice.accessKey,
    );
    if (repeated) return 'already_open' as const;
    const id = this.nextId++;
    const row = { id, userId, invoice, choices, version: 1 };
    this.rows.push({ ...row, status: 'OPEN', touchedAt: this.now() });
    return 'added' as const;
  }

  async current(userId: number): Promise<InvoiceDraft | null> {
    const row = this.openOf(userId).at(0);
    if (!row) return null;
    const { status: _status, touchedAt: _touchedAt, ...draft } = row;
    return draft;
  }

  async openCount(userId: number): Promise<number> {
    return this.openOf(userId).length;
  }

  async saveChoices(draft: InvoiceDraft, choices: DraftChoices) {
    const row = this.rows.find(
      ({ id, version }) => id === draft.id && version === draft.version,
    );
    if (!row) throw new Error(`rascunho ${draft.id} mudou`);
    Object.assign(row, { choices, version: draft.version + 1 });
    return { ...draft, choices, version: draft.version + 1 };
  }

  async claim(id: number, version: number): Promise<boolean> {
    const row = this.rows.find((r) => r.id === id && r.version === version);
    if (row?.status !== 'OPEN') return false;
    row.status = 'SAVING';
    return true;
  }

  async release(id: number): Promise<void> {
    for (const row of this.rows) if (row.id === id) row.status = 'OPEN';
  }

  async remove(id: number): Promise<void> {
    this.rows = this.rows.filter((row) => row.id !== id);
  }

  async finishIn(_tx: Prisma.TransactionClient, id: number): Promise<void> {
    if (!this.rows.some((row) => row.id === id && row.status === 'SAVING'))
      throw new Error(`rascunho ${id} não está reservado`);
    await this.remove(id);
  }

  async releaseAll(): Promise<void> {
    for (const row of this.rows) row.status = 'OPEN';
  }

  async deleteIdleSince(before: Date): Promise<number> {
    this.idleCutoffs.push(before);
    const kept = this.rows.filter((row) => row.touchedAt >= before);
    const gone = this.rows.length - kept.length;
    this.rows = kept;
    return gone;
  }

  private openOf(userId: number) {
    return this.rows.filter(
      (row) => row.userId === userId && row.status === 'OPEN',
    );
  }
}

/** Bacon (item 1) ligado a insumo com estoque no mercado da nota de exemplo. */
const BACON_LINK = {
  cnpjRoot: '11222333',
  code: '1001',
  supplyId: 10,
  supplyName: 'Bacon',
  countUnit: 'kg',
  baseQuantity: '1',
  unit: null,
  deductOnSale: true,
};

/** A conversa com os gastos de verdade em memória: só a SEFAZ, a foto e o banco são de mentira. */
export function buildInvoiceChat() {
  const time = { now: new Date('2026-09-22T22:00:00Z') };
  const clock = () => time.now;
  const repo = new FakeExpenseRepository();
  repo.stockLinks.push(BACON_LINK);
  repo.nicknames.set('11222333', 'Exemplo');
  const pages = new FakeNfcePageSource();
  const closings = new FakeClosingLookup();
  const types = new ExpenseTypeService(new FakeExpenseTypeRepository());
  const reader = buildInvoiceReader(repo, pages);
  const entry = new InvoiceExpenseEntryService(
    new ExpenseService(repo, closings, types, reader),
    new ExpenseInvoiceService(reader, repo, closings),
    reader,
    types,
    repo,
    closings,
  );
  const drafts = new FakeInvoiceDrafts(clock);
  const qr = new FakeQrReader(SAMPLE_KEY);
  const patient = new PatientNfceReader(
    new NfceReaderService(pages),
    async () => undefined,
    clock,
  );
  const intake = new InvoiceIntakeService(qr, patient, entry);
  const log: InvoiceChatLogEntry[] = [];
  const chat = new InvoiceChatService(
    intake,
    entry,
    drafts,
    new InvoiceViewService(entry, closings),
    new SaveInvoiceService(entry, drafts),
    clock,
    (e) => log.push(e),
  );
  return { chat, repo, pages, entry, drafts, qr, log, time };
}
