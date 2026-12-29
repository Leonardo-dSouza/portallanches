import type { CashApi } from '../../api/cash-api';
import type { Order } from '../../api/types';
import { FormError } from '../../components/FormError';
import { OrderStageContext, type OrderStage } from '../order-stage-context';
import { OrderListWindows } from '../OrderList';
import type { CashDay } from '../use-cash-day';
import { useFiadoDialogs } from '../use-fiado-dialogs';
import { useNow } from '../use-now';
import { useOrderListDialogs } from '../use-order-list-dialogs';
import { useReprint } from '../use-reprint';
import { BoardList } from './BoardList';
import { BoardView } from './BoardView';
import type { BoardListCriteria } from './list-criteria';
import { awaitsCourierCash } from './receivables';
import type { BoardActions } from './use-board-actions';

export type OrdersView = 'board' | 'list';

interface BoardOrdersProps {
  cash: CashApi;
  day: CashDay;
  view: OrdersView;
  actions: BoardActions;
  /** Os filtros da Lista moram na tela: continuam ao ir ao quadro ou a outra aba e voltar. */
  criteria: BoardListCriteria;
  onCriteriaChange(criteria: BoardListCriteria): void;
  /** O pedido aberto na comanda: a linha dele fica marcada na Lista. */
  editingId: number | null;
  onAdd(order: Order): void;
  onEdit(order: Order): void;
  onChanged(): void;
  onShowList(): void;
  onNewOrder(): void;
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
 * As abas Quadro e Lista, com as janelas do pedido uma vez só para os dois.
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
    onReceive: dialogs.setReceivingOpen,
  };
  return (
    <OrderStageContext.Provider value={stageOf(day, actions)}>
      {/* Com o pop-up aberto, a recusa aparece nele (ao lado da tecla do status). */}
      {!dialogs.viewing && <FormError message={actions.error} />}
      {view === 'board' ? (
        <BoardView
          {...{ day, now, keys }}
          onShowList={props.onShowList}
          onNewOrder={props.onNewOrder}
        />
      ) : (
        <BoardList
          {...{ ...shared, onAdd, onEdit }}
          criteria={props.criteria}
          onCriteriaChange={props.onCriteriaChange}
          editingId={props.editingId}
          onReprint={reprint}
        />
      )}
      <OrderListWindows {...shared} onReprint={reprint} onChanged={onChanged} />
    </OrderStageContext.Provider>
  );
}
