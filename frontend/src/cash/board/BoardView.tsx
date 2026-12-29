import { Store, Truck } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useAppSettings } from '../../settings/app-settings-context';
import type { CashDay } from '../use-cash-day';
import { boardColumns } from './board-columns';
import type { BoardKeys } from './board-keys';
import { BoardColumn } from './BoardColumn';
import { ColumnRail } from './ColumnRail';
import { EmptyBoard } from './EmptyBoard';
import { fiadoRailText } from './fiado-due-text';
import { closedColumns, isAnyOpen, openColumns } from './open-columns';
import { receivablesOf } from './receivables';
import { ReceivablesColumn } from './ReceivablesColumn';
import { useSettledColumns, type SettledColumns } from './use-settled-columns';

interface BoardViewProps {
  day: CashDay;
  now: Date;
  keys: BoardKeys;
  onShowList(): void;
  onNewOrder(): void;
}

/** Avisa quando a largura das colunas muda (não ao entrar no quadro). */
function useWidthChange(closed: string, onChange: () => void): void {
  const last = useRef(closed);
  useEffect(() => {
    if (last.current === closed) return;
    last.current = closed;
    onChange();
  }, [closed, onChange]);
}

const PREPARING = [
  { id: 'delivery', title: 'Entrega', Icon: Truck, wide: true },
  { id: 'counter', title: 'Balcão e iFood', Icon: Store, wide: false },
] as const;

const EMPTY_COLUMN = {
  delivery: 'Nenhuma entrega em preparo.',
  counter: 'Nenhum pedido em preparo.',
} as const;

function PreparingColumns(props: BoardViewProps & { view: SettledColumns }) {
  const { day, now, keys, view } = props;
  const { orderWaitLimits: limits } = useAppSettings();
  const columns = boardColumns(day.orders);
  return PREPARING.map(({ id, ...column }) =>
    view.shown[id] ? (
      <BoardColumn
        key={id}
        {...{ ...column, day, now, limits, keys }}
        orders={columns[id]}
        empty={EMPTY_COLUMN[id]}
        onCollapse={() => view.collapse(id)}
      />
    ) : (
      <ColumnRail
        key={id}
        title={column.title}
        arrived={columns[id].length}
        empty="nada em preparo"
        onExpand={() => view.expand(id)}
      />
    ),
  );
}

/**
 * O quadro: o que a cozinha faz, separado por tipo, e o dinheiro que falta entrar. A coluna sem nada
 * recolhe numa faixa, e as outras ficam com o espaço (2026-12-28).
 *
 * @example <BoardView day={day} now={now} keys={keys} onShowList={showList} onNewOrder={openNew} />
 */
export function BoardView(props: BoardViewProps) {
  const { day, keys, onShowList, onNewOrder } = props;
  const due = receivablesOf(day.orders, day.paymentMethods);
  const view = useSettledColumns(openColumns(boardColumns(day.orders), due));
  const closed = closedColumns(view.shown);
  useWidthChange(closed, keys.actions.hold);
  const dueCount = day.fiadoDue.length;
  // Fora da grade: as três colunas recolhidas deixavam o aviso com 150 px (2026-12-28).
  if (!isAnyOpen(view.shown))
    return <EmptyBoard {...{ dueCount, onNewOrder, onShowList }} />;
  return (
    <div className="board" data-closed={closed}>
      <PreparingColumns {...{ ...props, view }} />
      {view.shown.due ? (
        <ReceivablesColumn
          {...{ day, due, keys, onShowList }}
          onCollapse={() => view.collapse('due')}
        />
      ) : (
        <ColumnRail
          title="A receber"
          arrived={due.counter.length + due.courier.length}
          empty="nada agora"
          notice={fiadoRailText(dueCount)}
          onExpand={() => view.expand('due')}
        />
      )}
    </div>
  );
}
