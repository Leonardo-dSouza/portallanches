import { useLayoutEffect, useState, type RefObject } from 'react';
import {
  hiddenOrders,
  NO_HIDDEN_ORDERS,
  type CardSpot,
  type HiddenOrders,
} from './hidden-orders';

function spotsOf(column: HTMLElement): CardSpot[] {
  const origin = column.getBoundingClientRect().top - column.scrollTop;
  return [...column.querySelectorAll<HTMLElement>('.board-card')].map(
    (card) => {
      const { top, height } = card.getBoundingClientRect();
      return { top: top - origin, height, late: card.dataset.wait === 'late' };
    },
  );
}

const same = (a: HiddenOrders, b: HiddenOrders): boolean =>
  a.above === b.above && a.below === b.below && a.lateAbove === b.lateAbove;

/** Avisa quando a coluna rola ou muda de tamanho; devolve como parar. */
function watchColumn(column: HTMLElement, onMove: () => void): () => void {
  column.addEventListener('scroll', onMove, { passive: true });
  // O jsdom não tem ResizeObserver; lá não há tamanho para medir.
  const resize =
    typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(onMove);
  resize?.observe(column);
  return () => {
    column.removeEventListener('scroll', onMove);
    resize?.disconnect();
  };
}

/**
 * Mede quais cartões da coluna estão fora da vista, ao rolar, ao mudar de tamanho e quando os
 * pedidos ou as cores mudam (`content` é só o que faz medir de novo).
 *
 * @example const hidden = useHiddenOrders(columnRef, cardsKey);
 */
export function useHiddenOrders(
  column: RefObject<HTMLElement | null>,
  content: string,
): HiddenOrders {
  const [hidden, setHidden] = useState(NO_HIDDEN_ORDERS);
  useLayoutEffect(() => {
    const element = column.current;
    if (!element) return;
    const measure = () => {
      const view = { top: element.scrollTop, height: element.clientHeight };
      const next = hiddenOrders(spotsOf(element), view);
      setHidden((current) => (same(current, next) ? current : next));
    };
    measure();
    return watchColumn(element, measure);
  }, [column, content]);
  return hidden;
}
