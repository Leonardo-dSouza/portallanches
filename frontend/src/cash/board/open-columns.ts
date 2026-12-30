import type { Order } from '../../api/types';
import type { Receivables } from './receivables';

/** As colunas do Quadro, da esquerda para a direita. */
export const COLUMN_IDS = ['delivery', 'counter', 'due'] as const;
export type ColumnId = (typeof COLUMN_IDS)[number];
export type OpenColumns = Readonly<Record<ColumnId, boolean>>;

/** @example mapColumns((id) => id === 'due') // { delivery: false, counter: false, due: true } */
export const mapColumns = (isOpen: (id: ColumnId) => boolean): OpenColumns => ({
  delivery: isOpen('delivery'),
  counter: isOpen('counter'),
  due: isOpen('due'),
});

/**
 * Quais colunas têm o que mostrar; a vazia recolhe (pedido do usuário, 2026-12-28). A receber não
 * conta o que ainda está em preparo nem o fiado de outra noite: esses só aparecem como aviso.
 * O Balcão vazio só cede o lugar à Entrega larga: com poucas entregas, recolher deixava um vão ao
 * lado delas (2026-12-29).
 *
 * @example openColumns({ delivery: [], counter: [balcao] }, due, false).delivery // false
 */
export function openColumns(
  columns: { delivery: Order[]; counter: Order[] },
  due: Pick<Receivables, 'counter' | 'courier'>,
  wideDelivery: boolean,
): OpenColumns {
  const fewDeliveries = columns.delivery.length > 0 && !wideDelivery;
  return {
    delivery: columns.delivery.length > 0,
    counter: columns.counter.length > 0 || fewDeliveries,
    due: due.counter.length + due.courier.length > 0,
  };
}

/** @example isAnyOpen({ delivery: false, counter: false, due: false }) // false */
export const isAnyOpen = (open: OpenColumns): boolean =>
  COLUMN_IDS.some((id) => open[id]);

/** @example isSameColumns(open, open) // true */
export const isSameColumns = (a: OpenColumns, b: OpenColumns): boolean =>
  COLUMN_IDS.every((id) => a[id] === b[id]);

/**
 * As recolhidas, no formato que o CSS lê em `data-closed`.
 *
 * @example closedColumns({ delivery: false, counter: true, due: false }) // 'delivery due'
 */
export const closedColumns = (open: OpenColumns): string =>
  COLUMN_IDS.filter((id) => !open[id]).join(' ');
