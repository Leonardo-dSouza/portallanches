// Contrato público das compras (card 23, 2026-12-30): o que outro módulo pode usar daqui.
import type { Prisma } from '../generated/prisma/client.js';
import type { InvoiceSupplyLink } from './invoice-stock-entry.js';
import type { KnownSupply } from './supply-suggestion.js';

export const LAST_PAID_PRICES = Symbol('LAST_PAID_PRICES');

/** Quanto se pagou por unidade de contagem do insumo e quando (já com o desconto da nota). */
export interface LastPaidPrice {
  /** Pode ter mais de 2 casas: é o valor da embalagem dividido pelas unidades. */
  paidPerUnit: string;
  /** Instante da compra (ISO). */
  purchasedAt: string;
}

/** A compra mais nova de cada insumo pedido; insumo sem compra não entra no mapa. É custo: só admin. */
export interface LastPaidPriceReader {
  lastPaid(supplyIds: number[]): Promise<Map<number, LastPaidPrice>>;
}

export const INVOICE_LINKING = Symbol('INVOICE_LINKING');

/** Insumo ativo que um item de nota pode virar. */
export interface LinkableSupply extends KnownSupply {
  countUnit: string;
  /** Falso: a ligação vale só para o preço; nada entra no estoque. */
  deductOnSale: boolean;
  packages: { name: string; quantity: string }[];
}

/** Ligação escolhida na conversa e ainda não gravada. */
export interface ChosenLink extends InvoiceSupplyLink {
  /** Como o produto aparece em Compras. */
  productName: string;
  /** O insumo que o código tinha quando a pessoa escolheu; nulo = nenhum. */
  replaces: number | null;
}

export interface ItemLinkDecisions {
  cnpjRoot: string;
  userId: number;
  links: readonly ChosenLink[];
  /** Códigos que a pessoa mandou não ligar. */
  skippedCodes: readonly string[];
}

/** Ligação de item da nota pela conversa do bot (2026-12-30). */
export interface InvoiceLinking {
  linkableSupplies(): Promise<LinkableSupply[]>;
  storedLinks(cnpjRoot: string, codes: string[]): Promise<InvoiceSupplyLink[]>;
  /** Dos códigos dados, os que ficaram como "não ligar" nesta loja. */
  skippedCodes(cnpjRoot: string, codes: string[]): Promise<string[]>;
  /** Na transação do gasto, com a loja já gravada. 409 se o código foi ligado a outro insumo desde a escolha. */
  saveAll(
    tx: Prisma.TransactionClient,
    decisions: ItemLinkDecisions,
  ): Promise<void>;
}
