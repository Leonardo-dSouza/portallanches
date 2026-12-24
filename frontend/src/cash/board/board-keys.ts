import type { Order } from '../../api/types';
import type { BoardActions } from './use-board-actions';

/** O que as teclas dos cartões fazem, em qualquer coluna do quadro. */
export interface BoardKeys {
  actions: BoardActions;
  onOpen(order: Order): void;
  onAdd(order: Order): void;
  onEdit(order: Order): void;
  onReprint(order: Order): void;
  onReceive(order: Order): void;
}
