import type { CashApi } from '../../api/cash-api';
import type { Order } from '../../api/types';
import { FormError } from '../../components/FormError';
import { newestFirst } from '../order-filters';
import { OrderStageContext, type OrderStage } from '../order-stage-context';
import { OrderListWindows, OrderTable } from '../OrderList';
import type { CashDay } from '../use-cash-day';
import { useFiadoDialogs } from '../use-fiado-dialogs';
import { useNow } from '../use-now';
import { useOrderListDialogs } from '../use-order-list-dialogs';
import { useReprint } from '../use-reprint';
import { BoardView } from './BoardView';
import { awaitsCourierCash } from './receivables';
import type { BoardActions } from './use-board-actions';

export type OrdersView = 'board' | 'list';

interface BoardOrdersProps {
  cash: CashApi;
  day: CashDay;
  view: OrdersView;
  actions: BoardActions;
  /** O pedido aberto na comanda: a linha dele fica marcada na Lista. */
  editingId: number | null;
  onAdd(order: Order): void;
  onEdit(order: Order): void;
  onChanged(): void;
  onShowList(): void;
}

/** Na janela do pedido e na Lista, "Despachado" e a tecla "Motoboy acertou". */
function stageOf(day: CashDay, actions: BoardActions): OrderStage {
  return {
    wording: 'board',
    canSettle: (order) => awaitsCourierCash(order, day.paymentMethods),
    settle: actions.settle,
  };
}

/**
 * A aba Quadro: o quadro ou a lista, com as janelas do pedido uma vez só para os dois.
 *
 * @example <BoardOrders view="board" cash={cash} day={day} actions={actions} … />
 */
export function BoardOrders(props: BoardOrdersProps) {
  const { cash, day, view, actions, onAdd, onEdit, onChanged } = props;
  const dialogs = useOrderListDialogs(day, props);
  const fiado = useFiadoDialogs();
  const reprint = useReprint(day);
  const now = useNow();
  const locked = day.closing.status === 'CLOSED';
  const shared = { cash, day, locked, now, actions, fiado, dialogs };
  const keys = {
    actions,
    onOpen: dialogs.setViewing,
    onAdd,
    onEdit,
    onReprint: reprint,
    onReceive: dialogs.setReceivingOpen,
  };
  return (
    <OrderStageContext.Provider value={stageOf(day, actions)}>
      {/* Com o pop-up aberto, a recusa aparece nele (ao lado da tecla do status). */}
      {!dialogs.viewing && <FormError message={actions.error} />}
      {view === 'board' ? (
        <BoardView {...{ day, now, keys }} onShowList={props.onShowList} />
      ) : (
        <div className="card card-flush board-list">
          <OrderTable
            {...{ ...shared, onAdd, onEdit }}
            orders={newestFirst(day.orders)}
            due={day.fiadoDue}
            editingId={props.editingId}
            onReprint={reprint}
          />
        </div>
      )}
      <OrderListWindows {...shared} onReprint={reprint} onChanged={onChanged} />
    </OrderStageContext.Provider>
  );
}
