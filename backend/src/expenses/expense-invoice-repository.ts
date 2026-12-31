import type { NfceItem } from '../nfce/nfce-invoice.js';
import type { InvoiceSupplyLink } from '../purchases/invoice-stock-entry.js';
import type { OutsideDecision } from './outside-items.js';

export const EXPENSE_INVOICE_REPOSITORY = Symbol('EXPENSE_INVOICE_REPOSITORY');

/** Gasto que já usa a nota, para o aviso se ela já foi lançada e se está ativo ou cancelado. */
export interface InvoiceUse {
  expenseId: number;
  /** Noite do gasto (YYYY-MM-DD). */
  businessDate: string;
  canceled: boolean;
}

/** Tipo e observação do último gasto com nota do mesmo mercado. */
export interface InvoiceSuggestion {
  expenseTypeId: number;
  description: string | null;
}

/** Linha da nota gravada: como a SEFAZ mostra e se ficou fora da lanchonete (2026-10-25). */
export interface InvoiceItemRecord extends NfceItem {
  outsideBusiness: boolean;
  /** Desconto do item digitado do cupom (2026-12-19), 2 casas. */
  discount: string;
  /** Unitário pago (com o desconto); igual ao `unitPrice` sem desconto. */
  paidUnitPrice: string;
}

/** Nota presa a um gasto, com os itens, para a janela "Ver itens". */
export interface ExpenseInvoiceDetail {
  id: number;
  /** Nulos juntos (chave, número e série) no cupom sem nota fiscal. */
  accessKey: string | null;
  vendorName: string;
  legalName: string;
  issuerCnpj: string;
  number: number | null;
  series: number | null;
  issuedAt: string;
  itemsTotal: string;
  discount: string;
  /** Quanto do desconto da nota é da lanchonete (2026-11-08). */
  businessDiscount: string;
  amountDue: string;
  paymentLabel: string | null;
  items: InvoiceItemRecord[];
  expenseId: number;
  /** Valor lançado no gasto (pode diferir do "a pagar" da nota). */
  expenseAmount: string;
  closingId: number;
}

export interface ExpenseInvoiceRepository {
  findUseByKey(accessKey: string): Promise<InvoiceUse | null>;
  findDetail(id: number): Promise<ExpenseInvoiceDetail | null>;
  /** Apelido do mercado pela raiz do CNPJ (8 números); null sem apelido ou mercado novo. */
  findVendorNickname(cnpjRoot: string): Promise<string | null>;
  findLastSuggestion(cnpjRoot: string): Promise<InvoiceSuggestion | null>;
  /**
   * Decisões gravadas ("de fora" ou não) dos códigos no mercado, da nota mais nova (emissão)
   * para a mais antiga: a base do "lembrar" da prévia.
   */
  findOutsideDecisions(
    cnpjRoot: string,
    codes: string[],
  ): Promise<OutsideDecision[]>;
  /** Ligações dos itens da nota a insumos do estoque para sugerir entradas na prévia. */
  findStockLinks(
    cnpjRoot: string,
    codes: string[],
  ): Promise<InvoiceSupplyLink[]>;
}
