import type { ItemDiscount } from '../expenses/outside-items.js';
import type { PriceAlert } from './price-alert.js';

/** Período de Compras pela data de emissão da nota (dia de SP), já como instantes. */
export interface IssuedRange {
  /** Início do primeiro dia (inclusivo). */
  from: Date;
  /** Início do dia seguinte ao último (exclusivo). */
  until: Date;
}

/** Ligação de item da nota fiscal a um insumo do estoque. */
export interface ItemSupplyLink {
  supplyId: number;
  supplyName: string;
  baseQuantity: string;
  label: string | null;
  /** Produto com a marca; null = ligação antiga. */
  productName: string | null;
  /** Insumo com baixa na venda: só ele entra pelo "Lançar no estoque" (pedido do dono, 19/11). */
  deductOnSale: boolean;
  /**
   * Unidade da nota com que a ligação foi gravada ("FD"); null = ligação antiga, vale para todas.
   * Numa linha de outra unidade a base vem 1 e o front não deixa regravar por ela (2026-12-05).
   */
  unit: string | null;
}

/** Registro de ligação persistido no banco de dados. */
export interface ItemLinkRecord {
  id: number;
  vendorId: number;
  code: string;
  supplyId: number;
  baseQuantity: string;
  label: string | null;
  productName: string | null;
  /** Unidade da nota da ligação; null = ligação antiga (vale para todas). */
  unit: string | null;
}

/** Produto com a marca já usado num insumo (sugestão do "Ligar a insumo"). */
export interface LinkProduct {
  supplyId: number;
  productName: string;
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
  total: string;
  /** Desconto do item digitado do cupom (2026-12-19), 2 casas. */
  discount: string;
  /** Unitário pago (com o desconto); igual ao `unitPrice` quando não teve desconto. */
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
  /** Itens fora da lanchonete (2026-10-25): "20 itens · 3 fora". */
  outsideItemCount: number;
  /** Itens da lanchonete cujo preço unitário pago passou da base na data da nota. */
  aboveBaseCount: number;
  amountDue: string;
  /** Valor lançado no gasto (pode diferir do "a pagar"). */
  expenseAmount: string;
  /** Noite do caixa em que o gasto foi lançado (YYYY-MM-DD). */
  businessDate: string;
  /** Instante ISO em que a nota teve seus itens lançados no estoque; null se ainda não lançada. */
  stockEnteredAt: string | null;
  /** Nome do usuário admin que lançou a nota no estoque; null se ainda não lançada. */
  stockEnteredByName: string | null;
  items: PurchaseInvoiceItemRow[];
}

/** Uma linha de nota com o preço, para o resumo de preços. */
export interface ItemPriceRow {
  vendorId: number;
  vendorName: string;
  code: string;
  description: string;
  unit: string;
  unitPrice: string;
  /** Unitário pago com o desconto do item (2026-12-19): é o que Preços compara. */
  paidUnitPrice: string;
  invoiceId: number;
  position: number;
  issuedAt: Date;
}

/** Produto de um mercado (mercado + código) na aba Compras → Preços. */
export interface ProductPriceSummary {
  vendorId: number;
  vendorName: string;
  code: string;
  /** Descrição e unidade da última compra. */
  description: string;
  unit: string;
  lastPrice: string;
  /** Unitário cheio da última compra quando ela teve desconto (para o riscado); null sem desconto. */
  lastGrossPrice: string | null;
  lastPurchasedAt: string;
  /** Preço na nota anterior à última; null com uma compra só. */
  previousPrice: string | null;
  minPrice: string;
  maxPrice: string;
  /** Notas em que o produto aparece (linhas repetidas da mesma nota contam uma vez). */
  purchaseCount: number;
  /** A que insumo e produto o item está ligado; null = sem insumo. */
  link: ProductLinkTag | null;
}

/** Insumo e produto com a marca de um item ligado (Preços → Por produto). */
export interface ProductLinkTag {
  supplyName: string;
  /** null = ligação antiga, sem produto. */
  productName: string | null;
}

/** A ligação de um item (mercado + código) resumida para a lista de preços. */
export interface ItemLinkTag extends ProductLinkTag {
  vendorId: number;
  code: string;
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
  /** Unitário pago com o desconto do item (2026-12-19). */
  paidUnitPrice: string;
  total: string;
}

/** Mercado na aba Compras → Mercados, com as notas do período. */
export interface VendorSummary {
  id: number;
  cnpjRoot: string;
  legalName: string;
  nickname: string | null;
  invoiceCount: number;
  /** Soma do "a pagar" das notas do período, menos os itens fora da lanchonete (2026-10-25). */
  total: string;
}

/** A nota e o gasto dela, para trocar os itens de fora em Compras (2026-10-25). */
export interface OutsideSnapshot {
  invoiceId: number;
  expenseId: number;
  /** Valor lançado no gasto agora. */
  expenseAmount: string;
  discount: string;
  businessDiscount: string;
  items: {
    position: number;
    total: string;
    /** Desconto do item gravado (2026-12-19), para recalcular o da lanchonete. */
    discount: string;
    outsideBusiness: boolean;
  }[];
}

/** O que gravar: as marcas novas, o desconto da lanchonete e o valor do gasto, se ele ainda for o lido antes. */
export interface OutsideItemsChange {
  invoiceId: number;
  expenseId: number;
  positions: number[];
  businessDiscount: string;
  /** Descontos novos dos itens (2026-12-19); ausente = manter os gravados. */
  itemDiscounts?: ItemDiscount[];
  previousAmount: string;
  expenseAmount: string;
}

/** Resposta de trocar os itens de fora: o gasto com o valor novo. */
export interface OutsideItemsResult {
  invoiceId: number;
  expenseId: number;
  expenseAmount: string;
  outsideItemCount: number;
}

/** Uma compra ligada a um insumo do estoque, para o histórico de preços do insumo. */
export interface SupplyPriceRow {
  source: 'invoice' | 'expense';
  invoiceId: number | null;
  issuedAt: string;
  vendorName: string;
  /** Produto com a marca da ligação; a descrição da nota na ligação antiga. */
  productName: string;
  description: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  label: string | null;
  baseQuantity: string;
  paidPerUnit: string;
  /** Pago por unidade sem o desconto do item (para o riscado); null quando não teve desconto. */
  grossPerUnit: string | null;
  /** Base do insumo na data da nota; null = o insumo não tinha custo base (sem comparação). */
  basePerUnit: string | null;
  diffPercent: string | null;
  above: boolean;
}

/** Preço e variação da compra mais recente de um insumo. */
export interface SupplyLastPrice {
  source: 'invoice' | 'expense';
  issuedAt: string;
  vendorName: string;
  paidPerUnit: string;
  /** Pago por unidade sem o desconto do item; null quando não teve desconto. */
  grossPerUnit: string | null;
  /** null = o insumo não tinha custo base na data da nota. */
  diffPercent: string | null;
  above: boolean;
}

/** Uma compra ligada a insumo, com o produto com a marca, para o quadro de preços. */
export interface LinkedPurchase {
  supplyId: number;
  supplyName: string;
  countUnit: string;
  /** O da ligação; a descrição da nota na ligação antiga ou o nome do insumo no gasto. */
  productName: string;
  /** Agrupa os mercados/fornecedores sem misturar nota (`v12`) com gasto (`t5`). */
  marketKey: string;
  vendorName: string;
  /** Identificador da compra (`n12` nota, `g34` gasto) para contar compras distintas. */
  purchaseKey: string;
  issuedAt: Date;
  /** Linha na nota ou no gasto: desempate fixo entre linhas da mesma compra. */
  position: number;
  unitPrice: string;
  /** Unitário pago com o desconto do item (2026-12-19); no gasto, o próprio valor. */
  paidUnitPrice: string;
  /** Embalagens na linha (quantidade da nota, até 4 casas); 1 no gasto, onde `baseQuantity` já é a quantidade. */
  quantity: string;
  baseQuantity: string;
  /** Total da linha, 2 casas. */
  total: string;
  /** Desconto do item; '0.00' no gasto. O gasto do período abate. */
  discount: string;
}

/** Um preço no quadro: produto, mercado, pago por unidade do insumo e a data. */
export interface BoardPrice {
  productName: string;
  vendorName: string;
  paidPerUnit: string;
  /** Pago por unidade sem o desconto do item; null sem desconto (e em gasto sem nota). */
  grossPerUnit: string | null;
  issuedAt: string;
}

/**
 * Último preço de uma marca num mercado ou fornecedor. Lista única, da compra mais recente para a
 * mais antiga (2026-12-02: por marca e do mais barato primeiro, o preço de agosto vinha antes do
 * de ontem).
 */
export interface BoardOffer {
  productName: string;
  vendorName: string;
  paidPerUnit: string;
  grossPerUnit: string | null;
  issuedAt: string;
  purchaseCount: number;
  /** O mais barato do insumo: o mesmo do `cheapest` da linha. */
  cheapest: boolean;
}

/** Linha do quadro Compras → Preços → Por insumo. */
export interface SupplyPriceBoardRow {
  supplyId: number;
  supplyName: string;
  countUnit: string;
  last: BoardPrice;
  cheapest: BoardPrice;
  /** Gasto no período (soma dos totais das linhas), 2 casas. */
  spent: string;
  /** Unidades do insumo compradas no período (embalagens × unidades da embalagem), até 3 casas. */
  boughtQuantity: string;
  /** Gasto ÷ unidades compradas, até 4 casas; nulo sem unidade comprada (12/12, preço médio do assistente). */
  averagePerUnit: string | null;
  purchaseCount: number;
  offers: BoardOffer[];
}

/** Uma linha comprada do insumo; linhas da mesma nota ou gasto têm o mesmo `purchaseKey`. */
export interface PurchaseLine extends BoardPrice {
  purchaseKey: string;
  /** Unidades do insumo na linha, até 3 casas. */
  quantity: string;
}

/** O quadro de um insumo com cada compra do período e o menor preço pago nelas (assistente, 2026-12-21). */
export interface SupplyPriceHistoryRow extends SupplyPriceBoardRow {
  /** Menor preço pago no período; `cheapest` compara só o último preço de cada oferta. */
  lowest: BoardPrice;
  /** Da compra mais nova à mais antiga. */
  lines: PurchaseLine[];
}

/** Mapa da última compra ligada de cada insumo indexado pelo supplyId. */
export type SupplyLastPricesMap = Record<number, SupplyLastPrice>;

/** Item de um gasto sem nota exibido na aba Compras. */
export interface ExpensePurchaseItemRow {
  position: number;
  supplyId: number;
  supplyName: string;
  /** Quantidade na unidade do insumo, 3 casas. */
  quantity: string;
  unit: string;
  packageName: string | null;
  amount: string | null;
  expiresOn: string | null;
  enterStock: boolean;
}

/** Gasto sem nota com itens exibido na aba Compras. */
export interface ExpensePurchaseRow {
  expenseId: number;
  /** Noite do caixa (YYYY-MM-DD). */
  businessDate: string;
  createdAt: string;
  /** Nome do "Fornecedor ou conta" (o tipo do gasto). */
  vendorLabel: string;
  amount: string;
  itemCount: number;
  /** Itens com enterStock = true. */
  stockItemCount: number;
  /** Mesmo cálculo do "Preço a conferir" do gasto (`priceReviewOf`). */
  priceReview: boolean;
  items: ExpensePurchaseItemRow[];
}
