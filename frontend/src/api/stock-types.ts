import type { StockMovementKind } from './stock-movement-types';

/** Embalagem de compra: `quantity` unidades de contagem do insumo (ex.: fardo = 6). */
export interface SupplyPackage {
  name: string;
  /** Quantidade no formato da API, com ponto e até 3 casas (`'6'`, `'2.5'`). */
  quantity: string;
}

/** Seção do estoque (Geladeira, Armário...), na ordem da prateleira. */
export interface SupplySection {
  id: number;
  name: string;
  sortOrder: number;
  active: boolean;
}

export interface SupplyInput {
  name: string;
  countUnit: string;
  /** Estoque mínimo na unidade de contagem; null = sem alerta de baixa. */
  minStock: string | null;
  /** Controla estoque (baixa na venda e trava quando zera). */
  deductOnSale: boolean;
  dailyCount?: boolean;
  /** null = "Sem seção". */
  sectionId: number | null;
  active: boolean;
  packages: SupplyPackage[];
  /**
   * Preço de venda gravado no produto 1:1 do Cardápio (`Supply.saleProduct`).
   * Ausente = não mexe no preço; null = tira o preço.
   */
  salePrice?: string | null;
}

/** Produto do Cardápio que é o próprio insumo vendido (bebida, adicional de 1 un). */
export interface SaleProduct {
  id: number;
  name: string;
  /** Com 2 casas; null = sem preço. */
  salePrice: string | null;
}

/** Insumo lido; o custo só vem para o admin (2026-10-25), o caixa recebe sem o campo. */
export interface Supply extends Omit<SupplyInput, 'salePrice'> {
  id: number;
  saleProduct: SaleProduct | null;
  unitCost?: string | null;
}

export type StockCountStatus = 'COUNTED';

export interface StockLastMovement {
  kind: StockMovementKind;
  quantity: string;
  /** Instante ISO do último movimento. */
  at: string;
}

export interface StockFlags {
  expired: boolean;
  expiringSoon: boolean;
  belowMin: boolean;
  outOfStock: boolean;
  /** "Conferir": vendeu além do saldo (a próxima entrada ou ajuste acerta). */
  oversold: boolean;
}

/** Situação de um insumo que controla estoque; alertas calculados no servidor na data de negócio. */
export interface StockItem {
  supplyId: number;
  name: string;
  sectionId: number | null;
  countUnit: string;
  minStock: string | null;
  quantity: string;
  lots: { id: number; remaining: string; expiresOn: string | null }[];
  nextExpiry: string | null;
  lastMovement: StockLastMovement | null;
  /** Vendido além do saldo do sistema, ainda sem entrada ou ajuste; null = nada. */
  oversold: string | null;
  flags: StockFlags;
}

export interface StockCountItem {
  supplyId: number;
  status: StockCountStatus;
  quantity: string;
}

/** Insumo sem saldo suficiente ao salvar um pedido ao vivo (409 `STOCK_OUT`). */
export interface StockOutItem {
  supplyId: number;
  supplyName: string;
  available: string;
  needed: string;
}
