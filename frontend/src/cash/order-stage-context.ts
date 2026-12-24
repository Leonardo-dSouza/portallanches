import { createContext, useContext } from 'react';
import type { Order } from '../api/types';
import type { StageWording } from './order-status-view';

/**
 * O que muda nas etapas entre os dois layouts do Caixa (2026-12-23): o nome de "Saiu" e a tecla
 * "Motoboy acertou". A janela do pedido e a lista são as mesmas nos dois, por isso vem por contexto.
 */
export interface OrderStage {
  wording: StageWording;
  canSettle(order: Order): boolean;
  settle(order: Order): void;
}

/** Sem provider: os textos do layout antigo e nenhum acerto. */
export const OrderStageContext = createContext<OrderStage>({
  wording: 'classic',
  canSettle: () => false,
  settle: () => undefined,
});

/** @example const { wording } = useOrderStage(); statusLabel(order.status, wording); */
export function useOrderStage(): OrderStage {
  return useContext(OrderStageContext);
}
