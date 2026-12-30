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
import { useWideDelivery } from './use-wide-delivery';

interface BoardViewProps {
  day: CashDay;
  now: Date;
  keys: BoardKeys;
  onShowList(): void;
  onNewOrder(): void;
}

/** Avisa quando a largura das colunas muda (não ao entrar no quadro). */
function useWidthChange(layout: string, onChange: () => void): void {
  const last = useRef(layout);
  useEffect(() => {
    if (last.current === layout) return;
    last.current = layout;
    onChange();
  }, [layout, onChange]);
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
  const columns = boardColumns(day.orders);
  const view = useSettledColumns(openColumns(columns, due));
  const wide = useWideDelivery(columns.delivery.length);
  const closed = closedColumns(view.shown);
  useWidthChange(`${closed} ${wide}`, keys.actions.hold);
  const dueCount = day.fiadoDue.length;
  // Fora da grade: as três colunas recolhidas deixavam o aviso com 150 px (2026-12-28).
  if (!isAnyOpen(view.shown))
    return <EmptyBoard {...{ dueCount, onNewOrder, onShowList }} />;
  return (
    <div
      className="board"
      data-closed={closed}
      data-few-deliveries={!wide || undefined}
    >
      <PreparingColumns {...{ ...props, view }} />
      {view.shown.due ? (
        <ReceivablesColumn
          {...{ day, due, keys, onShowList }}
          onCollapse={() => view.collapse('due')}
        />
      ) : (
        <ColumnRail
          title="A receber"
          empty="nada agora"
          notice={fiadoRailText(dueCount)}
          onExpand={() => view.expand('due')}
        />
      )}
    </div>
  );
}
