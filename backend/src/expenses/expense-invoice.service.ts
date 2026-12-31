import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { SessionUser } from '../auth/session-user.js';
import { CLOSING_LOOKUP, type ClosingLookup } from '../closing/closing.api.js';
import type { PurchaseDocument } from '../nfce/nfce-invoice.js';
import {
  buildStockCandidates,
  type InvoiceStockCandidate,
  type InvoiceSupplyLink,
} from '../purchases/invoice-stock-entry.js';
import { parseInvoicePreviewInput } from './expense-input.js';
import { ExpenseInvoiceReader } from './expense-invoice-reader.js';
import {
  latestOutsideCodes,
  suggestedOutsidePositions,
  type OutsideDecision,
} from './outside-items.js';
import { cnpjRootOf, vendorDisplayName } from './vendor-display.js';
import {
  EXPENSE_INVOICE_REPOSITORY,
  type ExpenseInvoiceDetail,
  type ExpenseInvoiceRepository,
  type InvoiceSuggestion,
} from './expense-invoice-repository.js';

/** O que as consultas por mercado devolvem para a prévia da nota. */
interface VendorKnowledge {
  nickname: string | null;
  suggestion: InvoiceSuggestion | null;
  decisions: OutsideDecision[];
  stockLinks: InvoiceSupplyLink[];
}

/** Nota lida antes de salvar o gasto, com mercado, sugestão, itens de fora e candidatos ao estoque. */
export interface InvoicePreview {
  invoice: PurchaseDocument;
  vendorName: string;
  suggestion: InvoiceSuggestion | null;
  /** Itens que a nota mais recente do mercado marcou como fora da lanchonete (2026-10-25). */
  outsidePositions: number[];
  /** Itens da lanchonete ligados a insumo que controla estoque (sem preço para o CAIXA). */
  stockCandidates: InvoiceStockCandidate[];
}

@Injectable()
export class ExpenseInvoiceService {
  constructor(
    @Inject(ExpenseInvoiceReader) private readonly reader: ExpenseInvoiceReader,
    @Inject(EXPENSE_INVOICE_REPOSITORY)
    private readonly invoices: ExpenseInvoiceRepository,
    @Inject(CLOSING_LOOKUP) private readonly closings: ClosingLookup,
  ) {}

  /**
   * Lê a nota, na SEFAZ ou no HTML salvo, para o caixa conferir antes de salvar o gasto.
   *
   * @example await service.preview({ code: 'https://…/qrcode?p=3526…' })
   */
  async preview(body: unknown): Promise<InvoicePreview> {
    const { source, expenseId } = parseInvoicePreviewInput(body);
    return this.previewOf(await this.reader.readUnused(source, expenseId));
  }

  /**
   * A prévia de uma nota já lida: mercado, sugestão, itens de fora e candidatos ao estoque.
   *
   * @example (await service.previewOf(invoice)).vendorName // 'Assaí'
   */
  async previewOf(invoice: PurchaseDocument): Promise<InvoicePreview> {
    const known = await this.knownAboutVendor(invoice);
    const outsidePositions = suggestedOutsidePositions(
      invoice.items,
      latestOutsideCodes(known.decisions),
    );
    return {
      invoice,
      vendorName: vendorDisplayName({
        nickname: known.nickname,
        legalName: invoice.issuerName,
      }),
      suggestion: known.suggestion,
      outsidePositions,
      stockCandidates: buildStockCandidates(
        invoice.items,
        outsidePositions,
        known.stockLinks,
      ),
    };
  }

  /** O que já se sabe do mercado da nota: apelido, último gasto, itens de fora e ligações. */
  private async knownAboutVendor(
    invoice: PurchaseDocument,
  ): Promise<VendorKnowledge> {
    const cnpjRoot = cnpjRootOf(invoice.issuerCnpj);
    const codes = invoice.items.map((item) => item.code);
    const [nickname, suggestion, decisions, stockLinks] = await Promise.all([
      this.invoices.findVendorNickname(cnpjRoot),
      this.invoices.findLastSuggestion(cnpjRoot),
      this.invoices.findOutsideDecisions(cnpjRoot, codes),
      this.invoices.findStockLinks(cnpjRoot, codes),
    ]);
    return { nickname, suggestion, decisions, stockLinks };
  }

  /** Nota de um gasto com os itens; o caixa só vê as da noite em andamento. */
  async detail(user: SessionUser, id: number): Promise<ExpenseInvoiceDetail> {
    const detail = await this.invoices.findDetail(id);
    if (!detail)
      throw new NotFoundException(`Nota fiscal ${id} não encontrada`);
    const closing = await this.closings.getById(detail.closingId);
    this.closings.assertViewable(user, closing);
    return detail;
  }
}
