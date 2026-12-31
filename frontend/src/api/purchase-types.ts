import type { Money } from './types';

/** Ligação de item da nota fiscal a um insumo do estoque. */
export interface ItemSupplyLink {
  supplyId: number;
  supplyName: string;
  baseQuantity: string;
  label: string | null;
  /** Produto com a marca ("Bacon Seara kg"); null = ligação antiga. */
  productName: string | null;
  /** Insumo com Controla estoque ligado: entra pela confirmação do gasto. */
  deductOnSale: boolean;
  /** Unidade da nota com que a ligação foi gravada ("FD"); null ou ausente = vale para todas. */
  unit?: string | null;
}

/** Produto com a marca já usado num insumo (`GET /purchases/item-links/products`). */
export interface LinkProduct {
  supplyId: number;
  productName: string;
}

/** Alerta de preço pago em comparação com o custo base do insumo. */
export interface PriceAlert {
  paidPerUnit: string;
  basePerUnit: string;
  diffPercent: string;
  above: boolean;
}

/** Linha de item de nota fiscal com a ligação ao insumo e o alerta de preço. */
export interface PurchaseInvoiceItemRow {
  /** Id do item: a entrada no estoque pela nota escolhe os itens por ele. */
  id: number;
  position: number;
  code: string;
  description: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  total: Money;
  /** Desconto do item digitado do cupom (2026-12-19); '0.00' sem desconto. */
  discount: Money;
  /** Unitário pago com o desconto; igual ao `unitPrice` sem desconto. */
  paidUnitPrice: string;
  outsideBusiness: boolean;
  link: ItemSupplyLink | null;
  alert: PriceAlert | null;
}

/** Nota na aba Compras → Notas. */
export interface PurchaseInvoiceRow {
  id: number;
  expenseId: number;
  vendorId: number;
  vendorName: string;
  /** Nulos juntos no cupom sem nota fiscal (2026-12-31). */
  number: number | null;
  series: number | null;
  issuedAt: string;
  itemCount: number;
  /** Itens fora da lanchonete (2026-10-25). */
  outsideItemCount: number;
  /** Itens da lanchonete cujo preço unitário pago passou da base na data da nota. */
  aboveBaseCount: number;
  amountDue: Money;
  /** Valor lançado no gasto (pode diferir do "a pagar"). */
  expenseAmount: Money;
  /** Noite do caixa em que o gasto foi lançado (YYYY-MM-DD). */
  businessDate: string;
  /** Instante ISO em que a nota teve seus itens lançados no estoque; null se ainda não lançada. */
  stockEnteredAt?: string | null;
  /** Nome do usuário admin que lançou a nota no estoque; null se ainda não lançada. */
  stockEnteredByName?: string | null;
  items?: PurchaseInvoiceItemRow[];
}

/** Dados para vincular um item da nota fiscal a um insumo do estoque. */
export interface ItemLinkInput {
  vendorId: number;
  code: string;
  supplyId: number;
  baseQuantity: string;
  label: string | null;
  /** Produto com a marca: junta o mesmo produto de mercados diferentes no insumo. */
  productName: string;
  /** Unidade da linha ligada ("FD"); em outra unidade a linha conta avulso. */
  unit: string;
}

/** Uma compra no histórico de preços do insumo (`GET /purchases/supplies/:id/prices`). */
export interface SupplyPriceRecord {
  source: 'invoice' | 'expense';
  invoiceId: number | null;
  issuedAt: string;
  vendorName: string;
  /** Produto com a marca da ligação; a descrição da nota na ligação antiga ou nome do insumo no gasto. */
  productName: string;
  description: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  label: string | null;
  baseQuantity: string;
  /** Pago por unidade do insumo, já com o desconto do item (2026-12-19). */
  paidPerUnit: string;
  /** Pago por unidade sem o desconto, para o riscado; null sem desconto. */
  grossPerUnit: string | null;
  /** null = o insumo não tinha custo base na data (sem comparação). */
  basePerUnit: string | null;
  diffPercent: string | null;
  above: boolean;
}

/** Último preço pago de um insumo nas compras (`GET /purchases/supplies/last-prices`). */
export interface SupplyLastPrice {
  /** De onde veio o último preço: nota fiscal ou gasto sem nota (2026-12-02). */
  source: 'invoice' | 'expense';
  issuedAt: string;
  vendorName: string;
  paidPerUnit: string;
  /** Pago por unidade sem o desconto do item; null sem desconto. */
  grossPerUnit: string | null;
  /** null = o insumo não tinha custo base na data da nota. */
  diffPercent: string | null;
  above: boolean;
}

export type SupplyLastPricesMap = Record<number, SupplyLastPrice>;

/** Insumo e produto com a marca de um item ligado (Preços → Por produto). */
export interface ProductLinkTag {
  supplyName: string;
  /** null = ligação antiga, sem produto. */
  productName: string | null;
}

/** Produto de um mercado (mercado + código) na aba Compras → Preços. */
export interface ProductPriceSummary {
  vendorId: number;
  vendorName: string;
  code: string;
  description: string;
  unit: string;
  /** Preços pagos (com o desconto do item, 2026-12-19), até 4 casas, em texto da API ('19.9'). */
  lastPrice: string;
  /** Unitário cheio da última compra quando ela teve desconto (o riscado); null sem desconto. */
  lastGrossPrice: string | null;
  lastPurchasedAt: string;
  previousPrice: string | null;
  minPrice: string;
  maxPrice: string;
  purchaseCount: number;
  /** A que insumo e produto o item está ligado; null = sem insumo. */
  link: ProductLinkTag | null;
}

/** Uma compra do produto, no histórico. */
export interface ProductPurchase {
  invoiceId: number;
  /** Nulo no cupom sem nota fiscal. */
  invoiceNumber: number | null;
  issuedAt: string;
  description: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  /** Unitário pago com o desconto do item (2026-12-19); igual ao `unitPrice` sem desconto. */
  paidUnitPrice: string;
  total: Money;
}

/** Mercado na aba Compras → Mercados, com as notas do período. */
export interface VendorSummary {
  id: number;
  cnpjRoot: string;
  legalName: string;
  nickname: string | null;
  invoiceCount: number;
  total: Money;
}

/** Resposta de marcar os itens de fora em Compras: o gasto daquela noite com o valor novo. */
export interface OutsideItemsResult {
  invoiceId: number;
  expenseId: number;
  expenseAmount: Money;
  outsideItemCount: number;
}

/** Produto pelo mercado e pelo código da nota. */
export interface ProductKey {
  vendorId: number;
  code: string;
}

/** Um preço no quadro Por insumo: produto, mercado, pago por unidade do insumo e a data. */
export interface BoardPrice {
  productName: string;
  vendorName: string;
  paidPerUnit: string;
  /** Pago por unidade sem o desconto do item (2026-12-19); null sem desconto. */
  grossPerUnit: string | null;
  issuedAt: string;
}

/**
 * Último preço de uma marca num mercado ou fornecedor; a lista vem da compra mais recente para a
 * mais antiga (2026-12-02). `cheapest` = o mais barato do insumo.
 */
export interface BoardOffer {
  productName: string;
  vendorName: string;
  paidPerUnit: string;
  grossPerUnit: string | null;
  issuedAt: string;
  purchaseCount: number;
  cheapest: boolean;
}

/** Linha do quadro Compras → Preços → Por insumo (`GET /purchases/supplies/price-board`). */
export interface SupplyPriceBoardRow {
  supplyId: number;
  supplyName: string;
  countUnit: string;
  last: BoardPrice;
  cheapest: BoardPrice;
  /** Gasto no período, 2 casas. */
  spent: string;
  purchaseCount: number;
  offers: BoardOffer[];
}

/** Item de um gasto sem nota exibido na aba Compras. */
export interface ExpensePurchaseItemRow {
  position: number;
  supplyId: number;
  supplyName: string;
  quantity: string;
  unit: string;
  packageName: string | null;
  amount: Money | null;
  expiresOn: string | null;
  enterStock: boolean;
}

/** Gasto sem nota com itens exibido na aba Compras (`GET /purchases/expense-purchases`). */
export interface ExpensePurchaseRow {
  expenseId: number;
  businessDate: string;
  createdAt: string;
  vendorLabel: string;
  amount: Money;
  itemCount: number;
  stockItemCount: number;
  priceReview: boolean;
  items: ExpensePurchaseItemRow[];
}
