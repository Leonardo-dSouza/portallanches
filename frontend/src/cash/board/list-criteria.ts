import type { FiadoDueOrder } from '../../api/fiado-types';
import type { Order } from '../../api/types';
import { searchKey } from '../menu-lookup';
import {
  ALL_ORDERS,
  matchesCriteria,
  type FilterOption,
  type OrderCriteria,
  type StatusFilter,
} from '../order-filters';

/** O Status da lista nova: a entrega que saiu fica separada da entregue. */
export type BoardStage = 'preparing' | 'dispatched' | 'delivered' | 'canceled';

/** Os filtros de sempre, com o Status próprio e a busca por nome ou número. */
export interface BoardListCriteria {
  /** O `status` daqui não é usado: quem manda é o `stage`. */
  base: OrderCriteria;
  stage: BoardStage | null;
  text: string;
}

export const ALL_BOARD_ORDERS: BoardListCriteria = {
  base: ALL_ORDERS,
  stage: null,
  text: '',
};

const STAGE_LABEL: Readonly<Record<BoardStage, string>> = {
  preparing: 'Em preparo',
  dispatched: 'Despachado',
  delivered: 'Entregue',
  canceled: 'Cancelado',
};

/** O filtro da lista antiga que contém cada etapa: lá, "Entregue" inclui a que saiu. */
const CLASSIC_STATUS: Readonly<Record<BoardStage, StatusFilter>> = {
  preparing: 'preparing',
  dispatched: 'done',
  delivered: 'done',
  canceled: 'canceled',
};

function matchesStage(order: Order, stage: BoardStage | null): boolean {
  const isOut = order.status === 'OUT_FOR_DELIVERY';
  if (stage === 'dispatched') return isOut;
  return stage !== 'delivered' || !isOut;
}

const ORDER_NUMBER = /^#?(\d+)$/;

/** Só algarismos é o número exato do pedido; o resto é parte do nome. */
function matchesText(
  text: string,
  order: { dayNumber: number | null; customerName: string | null },
): boolean {
  const typed = searchKey(text);
  const number = ORDER_NUMBER.exec(typed);
  if (number) return order.dayNumber === Number(number[1]);
  return searchKey(order.customerName ?? '').includes(typed);
}

/** @example day.orders.filter((o) => matchesBoardList(o, { ...ALL_BOARD_ORDERS, text: 'jose' })) */
export function matchesBoardList(
  order: Order,
  { base, stage, text }: BoardListCriteria,
): boolean {
  const status = stage && CLASSIC_STATUS[stage];
  if (!matchesCriteria(order, { ...base, status })) return false;
  return matchesStage(order, stage) && matchesText(text, order);
}

/**
 * O fiado de outra noite na busca, só pelo nome: o número dele repete o de um pedido de hoje.
 *
 * @example matchesDueText(fiadoDoJoao, 'joao') // true
 */
export function matchesDueText(due: FiadoDueOrder, text: string): boolean {
  return matchesText(text, { ...due, dayNumber: null });
}

/**
 * As etapas do seletor Status, cada uma com a contagem da noite.
 *
 * @example stageOptions(day.orders)[1] // { value: 'dispatched', label: 'Despachado', count: 2 }
 */
export function stageOptions(orders: Order[]): FilterOption<BoardStage>[] {
  const stages = Object.keys(STAGE_LABEL) as BoardStage[];
  return stages.map((stage) => ({
    value: stage,
    label: STAGE_LABEL[stage],
    count: orders.filter((order) =>
      matchesBoardList(order, { ...ALL_BOARD_ORDERS, stage }),
    ).length,
  }));
}
