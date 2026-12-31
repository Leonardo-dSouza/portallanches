import type { ItemSupplyLink, PriceAlert } from './purchase-types';
import type { Money } from './types';

/** Resumo da nota presa ao gasto, como vem na lista de gastos. */
export interface ExpenseInvoiceSummary {
  id: number;
  /** Apelido do mercado ou, sem apelido, a razão social. */
  vendorName: string;
  issuedAt: string;
  itemCount: number;
  /** Itens fora da lanchonete (2026-10-25) e a soma deles. */
  outsideItemCount: number;
  outsideTotal: Money;
  amountDue: Money;
  discount?: Money;
  businessDiscount?: Money;
  stockEnteredAt?: string | null;
}

/** Desconto digitado de um item da nota (2026-12-19), como o corpo `itemDiscounts` leva. */
export interface ItemDiscount {
  position: number;
  discount: Money;
}

/** Linha da nota como a SEFAZ mostra; quantidade e preço em texto da API ('1.248', '19.9'). */
export interface InvoiceItem {
  position: number;
  code: string;
  description: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  total: Money;
  /** Desconto do item digitado do cupom (2026-12-19); a prévia da SEFAZ vem sem. */
  discount?: Money;
  /** Unitário pago com o desconto (4 casas quando teve desconto); a prévia vem sem. */
  paidUnitPrice?: string;
  /** Fora da lanchonete (2026-10-25); só na nota já gravada (a da prévia vem sem). */
  outsideBusiness?: boolean;
  link?: ItemSupplyLink | null;
  alert?: PriceAlert | null;
}

/** Campos da nota que a janela "Ver itens" mostra, venha ela da prévia ou de um gasto salvo. */
export interface InvoiceView {
  /** Chave, número e série são nulos juntos no cupom sem nota fiscal (2026-12-31). */
  accessKey: string | null;
  vendorName: string;
  legalName: string;
  issuerCnpj: string;
  number: number | null;
  series: number | null;
  issuedAt: string;
  itemsTotal: Money;
  discount: Money;
  /** Quanto do desconto da nota é da lanchonete (2026-11-08). */
  businessDiscount?: Money;
  amountDue: Money;
  paymentLabel: string | null;
  items: InvoiceItem[];
  /** Valor lançado no gasto; null na prévia, antes de salvar. */
  expenseAmount: Money | null;
}

/** Nota lida na SEFAZ (`POST /expense-invoices/preview`). */
export interface NfceInvoice {
  accessKey: string;
  issuerName: string;
  issuerCnpj: string;
  number: number;
  series: number;
  issuedAt: string;
  itemsTotal: Money;
  discount: Money;
  amountDue: Money;
  paymentLabel: string | null;
  items: InvoiceItem[];
}

export interface InvoiceSuggestion {
  expenseTypeId: number;
  description: string | null;
}

/** Candidato da nota elegível para entrar no estoque na confirmação do gasto (sem preço). */
export interface InvoiceStockCandidate {
  position: number;
  supplyId: number;
  supplyName: string;
  quantity: string;
  countUnit: string;
}

/** Item da nota escolhido para entrar no estoque ao salvar o gasto. */
export interface InvoiceStockChoice {
  position: number;
  expiresOn: string | null;
}

export interface InvoicePreview {
  invoice: NfceInvoice;
  vendorName: string;
  suggestion: InvoiceSuggestion | null;
  /** Itens que a nota mais recente do mercado marcou como de fora ("lembrar"). */
  outsidePositions: number[];
  /** Itens da lanchonete ligados a insumo que controla estoque. */
  stockCandidates?: InvoiceStockCandidate[];
}

/** Nota de um gasto salvo (`GET /expense-invoices/:id`). */
export interface ExpenseInvoiceDetail extends Omit<
  InvoiceView,
  'expenseAmount'
> {
  id: number;
  expenseId: number;
  expenseAmount: Money;
  closingId: number;
  businessDiscount: Money;
}
