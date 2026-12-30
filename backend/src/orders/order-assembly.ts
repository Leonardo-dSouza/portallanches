// Montagem do pedido a partir do corpo, da forma conferida e da entrega (saiu do OrderService em
// 2026-12-13 para o serviço ficar com a orquestração).
import { UnprocessableEntityException } from '@nestjs/common';
import type { OrderDiscount } from './order-discount.js';
import type { OrderInput } from './order-input.js';
import type { OrderEntry } from './order-pricing.js';
import type { OrderData, OrderRecord } from './order-repository.js';
import type { CustomerEntry, PaymentMethodEntry } from './orders.api.js';
import { statusForType, type OrderStatus } from './order-status.js';
import { priceListOf } from './price-list.js';

export const COUNTER_DELIVERY = {
  deliveryZoneId: null,
  deliveryFee: '0.00',
  customerId: null,
  customerName: null,
  customerPhone: null,
  customerStreet: null,
  customerNumber: null,
  customerReference: null,
  deliveryCode: null,
} as const;

/** O que o pedido copia do cliente e da zona (ou a falta deles, no balcão). */
export type DeliveryData = Omit<
  OrderData,
  | 'amount'
  | 'items'
  | 'type'
  | 'paymentMethodId'
  | 'paymentMode'
  | 'paymentParts'
  | 'diningOption'
  | 'status'
  | 'changeFor'
  | 'fiadoDueDate'
  | 'ifoodCode'
  | 'ifoodCommissionPercent'
  | 'prepaid'
  | 'discount'
>;

/**
 * Balcão com cliente (fiado, 2026-10-25): copia só o nome e o telefone; sem bairro e com taxa 0
 * (o endereço, se o cadastro tiver, é da entrega).
 *
 * @example counterCustomer(maria).customerName // 'Maria'
 */
export function counterCustomer(customer: CustomerEntry): DeliveryData {
  return {
    ...COUNTER_DELIVERY,
    customerId: customer.id,
    customerName: customer.name,
    customerPhone: customer.phone,
  };
}

/**
 * O que montar o pedido precisa além do corpo: o dia, o status e, na edição, as linhas da época
 * e o código de entrega que o cliente já recebeu.
 */
export interface ResolveContext {
  businessDate: string;
  status: OrderStatus;
  previous?: OrderEntry[];
  previousCode?: string | null;
  /** O pedido em edição: o tipo (a lista de preços), a comissão do iFood da época e o desconto. */
  before?: Pick<OrderRecord, 'type' | 'ifoodCommissionPercent' | 'discount'>;
}

/** A forma do pedido já conferida, com a comissão do iFood da época (null fora do iFood). */
export interface PaidWith {
  input: OrderInput;
  method: PaymentMethodEntry | null;
  commission: string | null;
}

/**
 * Linhas da edição que guardam o preço da época: só se a lista de preços não mudou. Trocar
 * balcão por iFood (ou o contrário) cobra tudo pela lista nova (2026-11-23).
 *
 * @example keptForPriceList('IFOOD', { previous: lines, before: { type: 'COUNTER', … } }) // []
 */
export function keptForPriceList(
  type: OrderInput['type'],
  context: ResolveContext,
): OrderEntry[] {
  const previous = context.previous ?? [];
  const beforeType = context.before?.type ?? type;
  if (priceListOf(beforeType) === priceListOf(type)) return previous;
  return [];
}

/**
 * O bairro da entrega, que vem do cadastro: o cliente do balcão (fiado, 2026-10-25) não tem
 * endereço, e o caixa completa o cadastro antes de mandar a entrega.
 *
 * @example deliveryZoneOf({ id: 5, street: 'Rua A', deliveryZoneId: 3, … }) // 3
 */
export function deliveryZoneOf(customer: CustomerEntry): number {
  if (customer.street !== null && customer.deliveryZoneId !== null)
    return customer.deliveryZoneId;
  throw new UnprocessableEntityException(
    `Cliente ${customer.id} sem endereço: entrega precisa de rua e bairro (complete o cadastro do cliente)`,
  );
}

/** O que o preço e a entrega já resolveram para o pedido. */
export interface PricedOrder {
  amount: string;
  items: OrderEntry[];
  delivery: DeliveryData;
  status: OrderStatus;
  /** Ausente = pedido sem desconto. */
  discount?: OrderDiscount;
}

/**
 * Junta o corpo, a forma conferida (no iFood, a forma do iFood e a comissão da época) e o que o
 * preço e a entrega resolveram nos dados do pedido a gravar.
 *
 * @example orderDataOf(input, { input, method, commission: null }, priced).amount // '35.60'
 */
export function orderDataOf(
  input: OrderInput,
  paid: PaidWith,
  priced: PricedOrder,
): OrderData {
  const { type, paymentMethodId, paymentMode, paymentParts } = paid.input;
  const { diningOption, changeFor, fiadoDueDate, ifoodCode, prepaid } = input;
  return {
    amount: priced.amount,
    items: priced.items,
    type,
    paymentMethodId,
    paymentMode,
    paymentParts,
    diningOption,
    status: priced.status,
    prepaid,
    changeFor,
    fiadoDueDate,
    ifoodCode,
    ifoodCommissionPercent: paid.commission,
    ...priced.delivery,
    // Sempre presente: a edição que tira o desconto precisa apagar o salvo.
    discount: priced.discount,
  };
}

/**
 * Contexto da edição: o dia do fechamento, o status para o tipo pedido e o que o pedido guarda da
 * época (linhas, código de entrega, tipo e comissão do iFood).
 *
 * @example editContextOf(order, '2026-12-13', 'DELIVERY').previousCode // 'A7'
 */
export function editContextOf(
  order: Pick<
    OrderRecord,
    | 'status'
    | 'items'
    | 'deliveryCode'
    | 'type'
    | 'ifoodCommissionPercent'
    | 'discount'
  >,
  businessDate: string,
  type: OrderInput['type'],
): ResolveContext {
  return {
    businessDate,
    status: statusForType(type, order.status),
    previous: order.items,
    previousCode: order.deliveryCode,
    before: order,
  };
}
