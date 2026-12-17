import type { Order, OrderType, PaymentMethod } from '../api/types';
import { ORDER_TYPE_LABEL } from './order-type-label';

/** As teclas da lista: Todos ou A pagar. */
export type QuickFilter = 'all' | 'open';

/** Entregue inclui a entrega que saiu: quem entrega é o motoboy (card 8, 2026-11-08). */
export type StatusFilter = 'preparing' | 'done' | 'canceled';

/**
 * Filtros da lista de pedidos (pedido do usuário, 2026-12-17): os seis de antes (Todos, A pagar,
 * Em preparo, Entregas, Balcão, Cancelados) não eram usados. Ficaram as teclas Todos e A pagar e
 * três seletores (pagamento, tipo e status) que se somam. Tudo cabe numa tela, sem paginação.
 */
export interface OrderCriteria {
  quick: QuickFilter;
  paymentMethodId: number | null;
  type: OrderType | null;
  status: StatusFilter | null;
}

/** Um item de seletor, com quantos pedidos da noite ele mostra. */
export interface FilterOption<T> {
  value: T;
  label: string;
  count: number;
}

export const ALL_ORDERS: OrderCriteria = {
  quick: 'all',
  paymentMethodId: null,
  type: null,
  status: null,
};

/** O "A pagar" do topo da tela (card 8) troca a aba e o filtro juntos. */
export const OPEN_ACCOUNTS: OrderCriteria = { ...ALL_ORDERS, quick: 'open' };

const STATUS_LABEL: Readonly<Record<StatusFilter, string>> = {
  preparing: 'Em preparo',
  done: 'Entregue',
  canceled: 'Cancelado',
};

/**
 * Cancelado (2026-10-15): só aparece com o Status Cancelado; os outros filtros e as contagens o
 * ignoram.
 *
 * @example isCanceled(pedidoCancelado) // true
 */
export function isCanceled(order: Order): boolean {
  return order.canceledAt !== null;
}

/**
 * Conta aberta: balcão ainda sem forma de pagamento (paga no fim). O importado da planilha
 * também não tem forma, mas não tem tipo.
 *
 * @example isOpenAccount(contaDaMaria) // true
 */
export function isOpenAccount(order: Order): boolean {
  return order.type === 'COUNTER' && order.paymentMethodId === null;
}

/**
 * Pago com a forma: a única ou uma das partes do dividido (o PIX de "PIX + Dinheiro" conta no PIX).
 *
 * @example paidWith(pixMaisDinheiro, PIX_ID) // true
 */
export function paidWith(order: Order, methodId: number): boolean {
  if (order.paymentMethodId === methodId) return true;
  return order.paymentParts.some((part) => part.paymentMethodId === methodId);
}

const STATUS_MATCHERS: Readonly<
  Record<StatusFilter, (order: Order) => boolean>
> = {
  // O importado da planilha (sem tipo) já nasceu entregue: fica fora do Em preparo.
  preparing: (order) => order.type !== null && order.status === 'PREPARING',
  done: (order) => order.status !== 'PREPARING',
  canceled: isCanceled,
};

/** O cancelado passa só no Status Cancelado, e só o cancelado passa nele. */
function passesCancellation(order: Order, criteria: OrderCriteria): boolean {
  return (criteria.status === 'canceled') === isCanceled(order);
}

/** @example orders.filter((o) => matchesCriteria(o, OPEN_ACCOUNTS)) */
export function matchesCriteria(
  order: Order,
  criteria: OrderCriteria,
): boolean {
  const { paymentMethodId, type, status } = criteria;
  if (!passesCancellation(order, criteria)) return false;
  if (criteria.quick === 'open' && !isOpenAccount(order)) return false;
  if (paymentMethodId !== null && !paidWith(order, paymentMethodId))
    return false;
  if (type !== null && order.type !== type) return false;
  return status === null || STATUS_MATCHERS[status](order);
}

/**
 * Algum seletor escolhido: "Todos" deixa de estar apertado e os fiados de outras noites saem.
 *
 * @example hasSelection({ ...ALL_ORDERS, type: 'DELIVERY' }) // true
 */
export function hasSelection(criteria: OrderCriteria): boolean {
  const { paymentMethodId, type, status } = criteria;
  return paymentMethodId !== null || type !== null || status !== null;
}

/**
 * Os fiados de outras noites a cobrar nesta ficam no topo de Todos e A pagar (2026-10-25), sem
 * seletor escolhido: eles não são pedidos desta noite.
 *
 * @example showsFiadoDue(OPEN_ACCOUNTS) // true
 */
export function showsFiadoDue(criteria: OrderCriteria): boolean {
  return !hasSelection(criteria);
}

/**
 * Todos limpa tudo. A pagar tira a forma escolhida: conta aberta não tem forma, os dois juntos
 * dariam lista vazia.
 *
 * @example withQuick(pixEscolhido, 'open') // { ...pixEscolhido, quick: 'open', paymentMethodId: null }
 */
export function withQuick(
  criteria: OrderCriteria,
  quick: QuickFilter,
): OrderCriteria {
  if (quick === 'all') return ALL_ORDERS;
  return { ...criteria, quick, paymentMethodId: null };
}

/**
 * Escolher uma forma desliga o A pagar, pelo mesmo motivo de `withQuick`.
 *
 * @example withPayment(OPEN_ACCOUNTS, PIX_ID) // { ...ALL_ORDERS, paymentMethodId: PIX_ID }
 */
export function withPayment(
  criteria: OrderCriteria,
  paymentMethodId: number | null,
): OrderCriteria {
  const quick = paymentMethodId === null ? criteria.quick : 'all';
  return { ...criteria, quick, paymentMethodId };
}

/**
 * Quantos pedidos em Todos e em A pagar; os fiados do dia (`dueCount`) somam no A pagar.
 *
 * @example quickCounts(day.orders, day.fiadoDue.length).open // 2
 */
export function quickCounts(
  orders: Order[],
  dueCount: number,
): Record<QuickFilter, number> {
  const count = (criteria: OrderCriteria) =>
    orders.filter((order) => matchesCriteria(order, criteria)).length;
  return { all: count(ALL_ORDERS), open: count(OPEN_ACCOUNTS) + dueCount };
}

/** Na lista sem pedido: a ativa, menos a do iFood, que a API grava sozinha e nunca vira tecla. */
function offeredWhenUnused(method: PaymentMethod): boolean {
  return method.active && !method.isIfood;
}

/**
 * As formas do seletor: as ativas e as usadas na noite (uma desativada ainda aparece se tem
 * pedido; o iFood, só com pedido), na ordem do cadastro. A contagem ignora os cancelados.
 *
 * @example paymentOptions(day.orders, day.paymentMethods)[0] // { value: 2, label: 'Dinheiro', count: 3 }
 */
export function paymentOptions(
  orders: Order[],
  methods: PaymentMethod[],
): FilterOption<number>[] {
  const live = orders.filter((order) => !isCanceled(order));
  const used = (method: PaymentMethod) =>
    live.filter((order) => paidWith(order, method.id)).length;
  return [...methods]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .filter((method) => offeredWhenUnused(method) || used(method) > 0)
    .map((method) => ({
      value: method.id,
      label: method.name,
      count: used(method),
    }));
}

/**
 * Balcão e Entrega; o iFood só quando a noite tem pedido dele (é raro: 1 a cada 4 noites).
 *
 * @example typeOptions(day.orders).map((o) => o.label) // ['Balcão', 'Entrega']
 */
export function typeOptions(orders: Order[]): FilterOption<OrderType>[] {
  const live = orders.filter((order) => !isCanceled(order));
  const count = (type: OrderType) =>
    live.filter((order) => order.type === type).length;
  const types: OrderType[] = ['COUNTER', 'DELIVERY'];
  if (count('IFOOD') > 0) types.push('IFOOD');
  return types.map((type) => ({
    value: type,
    label: ORDER_TYPE_LABEL[type],
    count: count(type),
  }));
}

/**
 * Em preparo, Entregue e Cancelado, cada um com a contagem da noite.
 *
 * @example statusOptions(day.orders)[2] // { value: 'canceled', label: 'Cancelado', count: 1 }
 */
export function statusOptions(orders: Order[]): FilterOption<StatusFilter>[] {
  const statuses = Object.keys(STATUS_LABEL) as StatusFilter[];
  return statuses.map((status) => ({
    value: status,
    label: STATUS_LABEL[status],
    count: orders.filter((order) =>
      matchesCriteria(order, { ...ALL_ORDERS, status }),
    ).length,
  }));
}

/**
 * Mais novo em cima (pedido do usuário, 2026-10-25): o último lançado aparece sem rolar a
 * tela. Pelo id, que cresce a cada pedido salvo; a API manda em ordem crescente.
 *
 * @example newestFirst([pedido1, pedido2]) // [pedido2, pedido1]
 */
export function newestFirst(orders: Order[]): Order[] {
  return [...orders].sort((a, b) => b.id - a.id);
}
