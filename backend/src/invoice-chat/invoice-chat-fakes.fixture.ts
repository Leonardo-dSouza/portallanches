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
import type { InvoiceSupplyLink } from '../purchases/invoice-stock-entry.js';
import type {
  InvoiceLinking,
  ItemLinkDecisions,
  LinkableSupply,
} from '../purchases/purchases.api.js';
import { LinkChatService } from './link-chat.service.js';
import { LinkItemsService } from './link-items.service.js';
import { SaveInvoiceService } from './save-invoice.service.js';
import type { InvoiceDraftRepository } from './persistence/invoice-draft-repository.js';
import type { QrReader } from './qr/qr-reader.js';
import { nfcePageHtml, SAVED_PAGE } from '../nfce/nfce-page.fixture.js';
import type {
  NfceInvoice,
  PurchaseDocument,
  ShopReceipt,
} from '../nfce/nfce-invoice.js';
import { isSameDocument } from './domain/same-document.js';
import { readSavedNfcePage } from '../nfce/nfce-saved-page.js';

export const SAMPLE_KEY = '35261011222333000181650010000012341123456780';

/** A nota de exemplo: 1. Bacon 49,24; 2. Ref cola 41,88; 3. Caixa térmica 1.234,50; desconto 5,62. */
export const sampleInvoice = (
  change: Partial<NfceInvoice> = {},
): NfceInvoice => ({
  ...readSavedNfcePage(nfcePageHtml(SAVED_PAGE)),
  ...change,
});

/** A mesma compra num cupom sem nota fiscal. */
export const sampleReceipt = (
  change: Partial<ShopReceipt> = {},
): ShopReceipt => ({
  ...sampleInvoice(),
  accessKey: null,
  number: null,
  series: null,
  ...change,
});

export const choicesOf = (
  change: Partial<DraftChoices> = {},
): DraftChoices => ({
  outsidePositions: [],
  itemDiscounts: [],
  excludedStock: [],
  links: [],
  skippedCodes: [],
  linking: null,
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

  async add(userId: number, invoice: PurchaseDocument, choices: DraftChoices) {
    const repeated = this.rows.some(
      (row) => row.userId === userId && isSameDocument(row.invoice, invoice),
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

export const supplyOf = (
  id: number,
  name: string,
  change: Partial<LinkableSupply> = {},
): LinkableSupply => ({
  id,
  name,
  countUnit: 'un',
  deductOnSale: true,
  knownAs: [],
  packages: [],
  ...change,
});

/** Ligações em memória, na mesma lista que os gastos leem: gravada, ela vale na próxima nota. */
export class FakeInvoiceLinking implements InvoiceLinking {
  supplies = [
    supplyOf(10, 'Bacon', { countUnit: 'kg' }),
    supplyOf(31, 'Refrigerante cola 2L', {
      packages: [{ name: 'Fardo', quantity: '6' }],
    }),
    supplyOf(32, 'Refrigerante cola lata'),
    supplyOf(33, 'Caixa térmica', { deductOnSale: false }),
    supplyOf(34, 'Queijo prato', { countUnit: 'kg' }),
  ];
  readonly skips = new Set<string>();

  constructor(
    private readonly links: (InvoiceSupplyLink & { cnpjRoot: string })[],
  ) {}

  async linkableSupplies() {
    return this.supplies;
  }

  async storedLinks(cnpjRoot: string, codes: string[]) {
    return this.links.filter(
      (link) => link.cnpjRoot === cnpjRoot && codes.includes(link.code),
    );
  }

  async skippedCodes(_cnpjRoot: string, codes: string[]) {
    return codes.filter((code) => this.skips.has(code));
  }

  async saveAll(_tx: unknown, decisions: ItemLinkDecisions): Promise<void> {
    const { cnpjRoot, links, skippedCodes } = decisions;
    for (const { productName: _name, replaces: _old, ...link } of links) {
      const at = this.links.findIndex(({ code }) => code === link.code);
      if (at >= 0) this.links.splice(at, 1);
      this.links.push({ ...link, cnpjRoot });
      this.skips.delete(link.code);
    }
    for (const code of skippedCodes) this.skips.add(code);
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
  const linking = new FakeInvoiceLinking(repo.stockLinks);
  const links = new LinkItemsService(linking, clock);
  const view = new InvoiceViewService(entry, closings);
  const chat = new InvoiceChatService(
    intake,
    entry,
    drafts,
    view,
    new SaveInvoiceService(entry, drafts, links),
    links,
    new LinkChatService(drafts, links, view, clock),
    clock,
    (e) => log.push(e),
  );
  return { chat, repo, pages, entry, drafts, qr, log, time, linking };
}
