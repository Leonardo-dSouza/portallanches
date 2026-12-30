import type {
  Customer,
  DeliveryZone,
  Order,
  OrderItemInput,
  OrderStatus,
  OrderType,
  PaymentMethod,
  PaymentPart,
  Product,
  ProductCost,
  StockOutItem,
  StockShortfall,
  UserRole,
} from '../api/types';
import { ApiError, type HttpMethod } from '../api/api-client';
import type { OrderEvent } from '../api/order-event-types';
import { fakeCancelRoute } from './fake-order-cancel';
import {
  applyFakeDiscounts,
  fakeDiscountRelease,
  requireFakeRelease,
} from './fake-order-discount';
import { requireFakeManager } from './fake-manager';
import { fakeOrderAmount, priceFakeItems } from './fake-order-pricing';
import { savedInto } from './fake-lists';
import { fakeOrderFiado, type FakeFiadoData } from './fake-fiado';

interface FakeOrderSources {
  customers: Customer[];
  zones: DeliveryZone[];
  products: Product[];
  paymentMethods: PaymentMethod[];
  fiado: FakeFiadoData;
}

/** O que as rotas de pedido do fake leem e mudam no `FakeApiClient`. */
export interface FakeOrderStore extends FakeOrderSources {
  orders: Order[];
  stockShortfalls: StockShortfall[];
  stockOutItems: StockOutItem[];
  /** Noite em andamento (o caixa imprime); false = caixa atrasado. */
  liveOrders: boolean;
  role: UserRole;
  /** Fora da trava do caixa: cancelar pede a senha do admin (o backend decide pela hora). */
  cancelNeedsManager: boolean;
  /** Fora da trava: editar (baixar o valor ou trocar a forma) pede a senha do admin. */
  editNeedsManager: boolean;
  /** Histórico de cada pedido, como o `GET /orders/:id/events` devolve. */
  orderEvents: Record<number, OrderEvent[]>;
  /** Pedidos de outras noites que o `GET /orders/:id` acha (o fiado da aba Fiado). */
  pastOrders: Order[];
  takeId(): number;
  /** Último valor pago dos produtos revendidos, só na liberação do desconto. */
  productCosts: ProductCost[];
  /** As liberações de desconto abertas (card 23). */
  discountReleases: string[];
}

type Body = Record<string, unknown>;

const CASHIER_FLOW: Record<OrderType, readonly OrderStatus[]> = {
  DELIVERY: ['PREPARING', 'OUT_FOR_DELIVERY'],
  COUNTER: ['PREPARING', 'DELIVERED'],
  IFOOD: ['PREPARING', 'DELIVERED'],
};
const ACCEPTED_FLOW: Record<OrderType, readonly OrderStatus[]> = {
  DELIVERY: ['PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'],
  COUNTER: ['PREPARING', 'DELIVERED'],
  IFOOD: ['PREPARING', 'DELIVERED'],
};

function fakeNextStatus(
  type: OrderType,
  current: OrderStatus,
): OrderStatus | null {
  const flow = CASHIER_FLOW[type];
  const index = flow.indexOf(current);
  return index >= 0 ? (flow[index + 1] ?? null) : null;
}

function fakePreviousStatus(
  type: OrderType,
  current: OrderStatus,
): OrderStatus | null {
  const flow = ACCEPTED_FLOW[type];
  const index = flow.indexOf(current);
  return index > 0 ? (flow[index - 1] ?? null) : null;
}
const STATUS_ROUTE = /^\/orders\/(\d+)\/status\/(next|previous)$/;
const CANCEL_ROUTE = /^\/orders\/(\d+)\/(cancel|restore|events)$/;
const ONE_ORDER_ROUTE = /^\/orders\/(\d+)$/;
const SETTLEMENT_ROUTE = /^\/orders\/(\d+)\/cash-settlement$/;
const PAYMENT_ROUTE = /^\/orders\/(\d+)\/payment$/;

/** `GET /orders/:id`: o pedido da noite ou de outra noite; 404 como o backend. */
function findOrder(store: FakeOrderStore, id: number): Order {
  const found = [...store.orders, ...store.pastOrders].find((o) => o.id === id);
  if (found) return found;
  throw new ApiError(404, `Pedido ${id} não encontrado`);
}

/** Fixos do pedido: o número, a hora, o status e o cancelamento que ele já tinha. */
type OrderIdentity = Pick<
  Order,
  | 'id'
  | 'dayNumber'
  | 'createdAt'
  | 'status'
  | 'statusChangedAt'
  | 'canceledAt'
  | 'cancelReason'
>;

/**
 * Pedido gravado como o backend devolve: preço do cadastro, taxa do bairro do cliente (ou a
 * sobrescrita), a cópia dos dados do cliente e, no balcão, o nome digitado. O balcão com cliente
 * (fiado) copia só o nome e o telefone.
 *
 * @example fakeOrderFrom({ items: [{ productId: 1, quantity: 2 }], type: 'COUNTER' }, identity, api).amount
 */
export function fakeOrderFrom(
  body: Body,
  identity: OrderIdentity,
  sources: FakeOrderSources,
  before?: Order,
): Order {
  const delivery = fakeDeliveryOf(body, sources);
  const priced = priceFakeItems(
    sources.products,
    body.items as OrderItemInput[],
  );
  const { items, discount } = applyFakeDiscounts(
    priced,
    body,
    delivery.deliveryFee,
    before,
  );
  const amount = fakeOrderAmount(items, delivery.deliveryFee, discount?.total);
  const {
    counterName,
    discount: _discount,
    discountReason: _reason,
    discountReleaseId: _releaseId,
    managerPassword: _password,
    ...fields
  } = body;
  return {
    ...identity,
    ...fields,
    ...fakePaymentOf(body),
    changeFor: body.changeFor ?? null,
    prepaid: Boolean(body.prepaid),
    items,
    amount,
    ...(discount && { discount }),
    diningOption: fakeDiningOption(body),
    ...delivery,
    ...fakeCustomerOf(body, sources, counterName),
    fiadoDueDate: body.fiadoDueDate ?? null,
    fiado: fakeOrderFiado(body, amount, sources.paymentMethods, sources.fiado),
  } as Order;
}

type FakePayment = Pick<
  Order,
  'paymentMethodId' | 'paymentMode' | 'paymentParts'
>;

/** Duas partes ou mais: a 1ª forma vira a do pedido (como o backend); senão, a forma enviada. */
function fakePaymentOf(body: Body): FakePayment {
  const parts = Array.isArray(body.paymentParts)
    ? (body.paymentParts as PaymentPart[])
    : [];
  const first = parts.length >= 2 ? parts[0] : undefined;
  if (first)
    return {
      paymentMethodId: first.paymentMethodId,
      paymentMode: first.paymentMode ?? null,
      paymentParts: parts,
    };
  return {
    paymentMethodId: sentMethodId(body.paymentMethodId),
    paymentMode: (body.paymentMode as Order['paymentMode']) ?? null,
    paymentParts: parts,
  };
}

function sentMethodId(value: unknown): number | null {
  if (value === undefined || value === null) return null;
  return Number(value);
}

/** Só o balcão tem "comer aqui ou levar"; sem escolha, leva. */
function fakeDiningOption(body: Body): Order['diningOption'] {
  if (body.type !== 'COUNTER') return null;
  return (body.diningOption as Order['diningOption']) ?? 'TAKEAWAY';
}

/** Entrega: a taxa do bairro do cliente (ou a sobrescrita) e o endereço copiado. */
function fakeDeliveryOf(body: Body, sources: FakeOrderSources) {
  const customer =
    body.type === 'DELIVERY'
      ? sources.customers.find((c) => c.id === body.customerId)
      : undefined;
  const zone = sources.zones.find((z) => z.id === customer?.deliveryZoneId);
  return {
    deliveryZoneId: zone?.id ?? null,
    deliveryFee: String(body.deliveryFee ?? zone?.fee ?? '0.00'),
    ...fakeAddressOf(customer),
  };
}

function fakeAddressOf(customer: Customer | undefined) {
  return {
    customerStreet: customer?.street ?? null,
    customerNumber: customer?.number ?? null,
    customerReference: customer?.reference ?? null,
  };
}

/** O balcão com cliente (fiado) copia só o nome e o telefone; sem cliente, o nome digitado. */
function fakeCustomerOf(
  body: Body,
  sources: FakeOrderSources,
  counterName: unknown,
) {
  const customer = sources.customers.find((c) => c.id === body.customerId);
  return {
    customerId: customer?.id ?? null,
    customerName: customer?.name ?? counterName ?? null,
    customerPhone: customer?.phone ?? null,
  };
}

function newIdentity(store: FakeOrderStore): OrderIdentity {
  const last = Math.max(0, ...store.orders.map((o) => o.dayNumber));
  return {
    id: store.takeId(),
    dayNumber: last + 1,
    createdAt: '2026-09-22T23:41:00Z',
    statusChangedAt: '2026-09-22T23:41:00Z',
    canceledAt: null,
    cancelReason: null,
    status: store.liveOrders ? 'PREPARING' : 'DELIVERED',
  };
}

function saveOrder(
  store: FakeOrderStore,
  method: HttpMethod,
  id: number,
  body: Body,
) {
  const previous = store.orders.find((o) => o.id === id);
  if (method === 'PUT' && store.editNeedsManager)
    requireFakeManager(store.role, body);
  requireFakeRelease(store, body);
  if (store.stockOutItems.length > 0) {
    const details = store.stockOutItems
      .map(
        (i) => `${i.supplyName} (tem ${i.available}, pedido pede ${i.needed})`,
      )
      .join('; ');
    const message = `Sem estoque no sistema: ${details}. Tire o item ou corrija o saldo.`;
    throw new ApiError(409, message, 'STOCK_OUT', {
      code: 'STOCK_OUT',
      message,
      items: store.stockOutItems,
    });
  }
  const identity = method === 'PUT' && previous ? previous : newIdentity(store);
  const order = fakeOrderFrom(body, identity, store, previous);
  store.orders = savedInto(store.orders, order, method);
  return {
    ...order,
    stockShortfalls: store.stockShortfalls,
    live: store.liveOrders,
  };
}

/**
 * Um passo no fluxo do tipo, como o `POST /orders/:id/status/next|previous`: só a partir do
 * status que a tela mandou (`from`), senão 409 como o backend.
 */
function stepStatus(
  store: FakeOrderStore,
  id: number,
  step: string,
  body: Body,
): Order {
  const order = store.orders.find((o) => o.id === id) as Order;
  if (body.from !== order.status)
    throw new ApiError(
      409,
      `Pedido #${order.dayNumber} já está em ${order.status}, não em ${String(body.from)}`,
    );
  const type = order.type ?? 'COUNTER';
  const next =
    step === 'next'
      ? fakeNextStatus(type, order.status)
      : fakePreviousStatus(type, order.status);
  if (!next)
    throw new ApiError(
      409,
      `Pedido #${order.dayNumber} já está em ${order.status}: esperado um status com ${step === 'next' ? 'próximo' : 'anterior'}`,
    );
  const changed = { ...order, status: next };
  store.orders = savedInto(store.orders, changed, 'PUT');
  return changed;
}

/** Entrega em Saiu, com alguma forma em Dinheiro e sem a marca Pago (como o backend). */
function owesFakeCash(store: FakeOrderStore, order: Order): boolean {
  if (order.type !== 'DELIVERY' || order.prepaid) return false;
  const used =
    order.paymentParts.length >= 2
      ? order.paymentParts.map((part) => part.paymentMethodId)
      : [order.paymentMethodId];
  return store.paymentMethods.some((m) => m.isCash && used.includes(m.id));
}

/** `POST /orders/:id/cash-settlement`: de Saiu para Entregue, com as recusas (409) do backend. */
function settleFakeCash(store: FakeOrderStore, id: number, body: Body): Order {
  const order = findOrder(store, id);
  const refuse = (why: string) =>
    new ApiError(409, `Pedido #${order.dayNumber} ${why}`);
  if (order.canceledAt) throw refuse('está cancelado');
  if (body.from !== order.status)
    throw refuse(`já está em ${order.status}, não em ${String(body.from)}`);
  if (order.status !== 'OUT_FOR_DELIVERY' || !owesFakeCash(store, order))
    throw refuse(
      'não tem dinheiro a acertar com o motoboy: esperado entrega em Saiu, com Dinheiro e sem a marca Pago',
    );
  const settled: Order = { ...order, status: 'DELIVERED' };
  store.orders = savedInto(store.orders, settled, 'PUT');
  return settled;
}

/**
 * Recebe uma conta A pagar: grava a forma e retorna o pedido atualizado.
 * 409 se o pedido não for mais A pagar (já tem forma de pagamento).
 */
function payFakeOrder(store: FakeOrderStore, id: number, body: Body): Order {
  const order = store.orders.find((o) => o.id === id) as Order;
  if (order.paymentMethodId !== null)
    throw new ApiError(409, `Pedido #${order.dayNumber} não é mais A pagar`);
  const parts = Array.isArray(body.paymentParts)
    ? (body.paymentParts as PaymentPart[])
    : [];
  const firstPart = parts[0];
  const paymentMethodId =
    parts.length >= 2 && firstPart
      ? firstPart.paymentMethodId
      : Number(body.paymentMethodId);
  const paymentMode =
    parts.length >= 2 && firstPart
      ? (firstPart.paymentMode ?? null)
      : ((body.paymentMode as Order['paymentMode']) ?? null);
  const paid = {
    ...order,
    paymentMethodId,
    paymentMode,
    paymentParts: parts,
    changeFor: (body.changeFor as string) ?? null,
  };
  store.orders = savedInto(store.orders, paid, 'PUT');
  return paid;
}

/**
 * Rotas `/orders` do fake: lista, grava (número do dia e status como o backend), muda o status,
 * cancela, desfaz e devolve o histórico.
 *
 * @example fakeOrderRoute(api, 'POST', '/orders', 0, body)
 */
export function fakeOrderRoute(
  store: FakeOrderStore,
  method: HttpMethod,
  path: string,
  id: number,
  body: Body,
): unknown {
  if (path === '/orders/discount-release')
    return fakeDiscountRelease(store, body);
  const status = STATUS_ROUTE.exec(path);
  if (status) return stepStatus(store, Number(status[1]), status[2], body);
  const cancel = CANCEL_ROUTE.exec(path);
  if (cancel) return fakeCancelRoute(store, Number(cancel[1]), cancel[2], body);
  const settlement = SETTLEMENT_ROUTE.exec(path);
  if (settlement) return settleFakeCash(store, Number(settlement[1]), body);
  const payment = PAYMENT_ROUTE.exec(path);
  if (method === 'POST' && payment)
    return payFakeOrder(store, Number(payment[1]), body);
  const one = ONE_ORDER_ROUTE.exec(path);
  if (method === 'GET' && one) return findOrder(store, Number(one[1]));
  if (method === 'GET') return store.orders;
  return saveOrder(store, method, id, body);
}
