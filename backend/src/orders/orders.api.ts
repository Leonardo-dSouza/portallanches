// Contrato público dos pedidos (Bloco 6 da refatoração, 2026-12-14): o que outro módulo pode ler daqui.
// O repositório e os adaptadores Prisma ficam internos. Três portas saem: o catálogo do pedido (o fiado e o
// consumo interno usam o mesmo cardápio do dia), a baixa no estoque (os pedidos definem, o estoque implementa)
// e o passo do histórico que o fiado grava na transação dele.
import type { Prisma } from '../generated/prisma/client.js';
import type { OrderEventInput } from './order-events.js';
import type { SaleProduct } from './order-pricing.js';
import type { SaleNeed } from './stock-needs.js';

export const ORDER_CATALOG = Symbol('ORDER_CATALOG');

export interface CatalogEntry {
  id: number;
  active: boolean;
}

export interface PaymentMethodEntry extends CatalogEntry {
  isCardTerminal: boolean;
  /** Dinheiro: só ela aceita o "Troco para". */
  isCash: boolean;
  /** Fiado (2026-10-25): exige o cliente e aceita a previsão de pagamento. */
  isFiado: boolean;
  /** iFood (2026-11-23): só o pedido IFOOD usa, gravada pela API; nenhuma tela a escolhe. */
  isIfood: boolean;
}

export interface DeliveryZoneEntry extends CatalogEntry {
  fee: string;
  /** O pedido para este bairro ganha o código de entrega (2026-11-21). */
  requiresDeliveryCode: boolean;
}

/** Cliente do cadastro; rua e bairro nulos no cliente do balcão (fiado, 2026-10-25). */
export interface CustomerEntry {
  id: number;
  name: string;
  phone: string | null;
  street: string | null;
  number: string | null;
  reference: string | null;
  deliveryZoneId: number | null;
}

/** Cadastros que um pedido referencia (formas de pagamento, bairros, clientes e cardápio). */
export interface OrderCatalog {
  findPaymentMethod(id: number): Promise<PaymentMethodEntry | null>;
  /** A forma do iFood (`is_ifood`, criada pela migração de 2026-11-23); null se sumiu. */
  findIfoodPaymentMethod(): Promise<PaymentMethodEntry | null>;
  /** A forma Dinheiro ativa (2026-12-30): onde fica o pedido de R$ 0,00; null se não há. */
  findCashPaymentMethod(): Promise<PaymentMethodEntry | null>;
  /** Comissão do iFood das configurações ('28' sem valor gravado), copiada no pedido IFOOD. */
  findIfoodCommissionPercent(): Promise<string>;
  findDeliveryZone(id: number): Promise<DeliveryZoneEntry | null>;
  findCustomer(id: number): Promise<CustomerEntry | null>;
  /**
   * Itens do cardápio com composição, com o preço e a situação do dia de negócio do pedido
   * (caixa atrasado usa o preço da época); ids inexistentes simplesmente não voltam.
   */
  findProductsForSale(
    ids: number[],
    businessDate: string,
  ): Promise<SaleProduct[]>;
}

/**
 * Baixa do pedido no estoque, gravada junto com ele: quem lançou e o que sai (vazio = só
 * devolve o que ele tinha baixado). Null = o pedido não mexe no estoque (caixa atrasado).
 */
export interface StockChange {
  userId: number;
  needs: SaleNeed[];
}

export const ORDER_STOCK = Symbol('ORDER_STOCK');

/** De quem é a baixa: um pedido ou um consumo interno (2026-10-23). */
export type SaleOwner = { orderId: number } | { staffConsumptionId: number };

/** Pedido ao vivo trava sem saldo (`block`); consumo interno segue gravando pendência (`allow`). */
export type SalePolicy = 'block' | 'allow';

/**
 * Baixa de um pedido (ou de um consumo interno) no estoque, gravada na mesma transação dele. O
 * módulo de estoque implementa (`stock/prisma-sale-stock.ts`); só os repositórios Prisma chamam.
 */
export interface OrderStockWriter {
  /**
   * Devolve o que o dono tinha baixado e baixa `needs` (vazio = só devolve). Com `policy = 'block'`
   * lança 409 `STOCK_OUT` se faltar saldo; com `'allow'` devolve o que o saldo não cobriu.
   */
  syncSale(
    tx: Prisma.TransactionClient,
    owner: SaleOwner,
    userId: number,
    needs: SaleNeed[],
    policy: SalePolicy,
  ): Promise<SaleShortfall[]>;
}

/** Insumo vendido além do saldo do sistema (fica "Conferir" na Situação). */
export interface SaleShortfall {
  supplyId: number;
  supplyName: string;
  /** Quanto faltou, na unidade de contagem ('1'). */
  missing: string;
}

export const ORDER_EVENT_WRITER = Symbol('ORDER_EVENT_WRITER');

/** Passo do histórico do pedido gravado por outro módulo (o fiado), na transação da mudança dele. */
export interface OrderEventWriter {
  write(
    tx: Prisma.TransactionClient,
    orderId: number,
    event: OrderEventInput,
  ): Promise<void>;
}
