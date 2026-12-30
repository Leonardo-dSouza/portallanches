import type { LucideIcon } from 'lucide-react';
import { useRef } from 'react';
import type { Order, OrderWaitLimits } from '../../api/types';
import type { CashDay } from '../use-cash-day';
import { boardCounts } from './board-columns';
import type { BoardKeys } from './board-keys';
import { BoardCard } from './BoardCard';
import { ColumnTitle } from './ColumnRail';
import { HiddenOrdersBar } from './HiddenOrdersBar';
import { useHiddenOrders } from './use-hidden-orders';
import { waitLevel } from './wait-level';

interface BoardColumnProps {
  title: string;
  Icon: LucideIcon;
  /** Dois cartões por linha com 4 ou mais (Entrega, a maioria dos pedidos) ou sempre um. */
  wide?: boolean;
  /** A frase da coluna sem pedido. */
  empty: string;
  /** O título da coluna vazia a recolhe; null = ela fica aberta. */
  onCollapse: (() => void) | null;
  orders: Order[];
  day: CashDay;
  now: Date;
  limits: OrderWaitLimits;
  keys: BoardKeys;
}

function ColumnHead(props: BoardColumnProps) {
  const { title, Icon, wide, orders, now, limits, onCollapse } = props;
  const { late } = boardCounts(orders, now, limits);
  return (
    <div className="board-column-head">
      <ColumnTitle onCollapse={onCollapse}>
        <Icon aria-hidden />
        {title}
      </ColumnTitle>
      <span>{wide ? `${orders.length} em preparo` : orders.length}</span>
      {late > 0 && (
        <b className="board-late">
          {late === 1 ? '1 atrasado' : `${late} atrasados`}
        </b>
      )}
    </div>
  );
}

/**
 * Uma coluna de pedidos em preparo, do mais antigo ao mais novo, com a faixa do que a rolagem
 * escondeu em cima e embaixo.
 *
 * @example <BoardColumn title="Entrega" Icon={Motorbike} wide orders={columns.delivery} … />
 */
export function BoardColumn(props: BoardColumnProps) {
  const { title, wide, empty, orders, day, now, limits, keys } = props;
  const list = useRef<HTMLDivElement>(null);
  // O nível de espera entra: um cartão escondido que fica atrasado pinta a faixa.
  const content = orders
    .map((o) => `${o.id}:${waitLevel(o.statusChangedAt, now, limits)}`)
    .join();
  const hidden = useHiddenOrders(list, content);
  const scrollBy = (pages: number) => {
    const column = list.current;
    if (column) column.scrollTop += pages * column.clientHeight;
  };
  const toTop = () => {
    if (list.current) list.current.scrollTop = 0;
  };
  return (
    <section
      className="board-column"
      aria-label={title}
      data-wide={wide || undefined}
    >
      <ColumnHead {...props} />
      <HiddenOrdersBar side="above" hidden={hidden} onReveal={toTop} />
      <div className="board-column-scroll" ref={list}>
        {orders.length === 0 && <p className="board-empty">{empty}</p>}
        <div className="board-cards">
          {orders.map((order) => (
            <BoardCard key={order.id} {...{ order, day, now, limits, keys }} />
          ))}
        </div>
      </div>
      <HiddenOrdersBar
        side="below"
        hidden={hidden}
        onReveal={() => scrollBy(1)}
      />
    </section>
  );
}
