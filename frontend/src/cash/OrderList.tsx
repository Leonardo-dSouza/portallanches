import type { ReactNode, RefObject } from 'react';
import { EmptyState } from '../components/EmptyState';
import type { CashApi } from '../api/cash-api';
import type { Order } from '../api/types';
import type { FiadoDueOrder } from '../api/fiado-types';
import { CancelOrderDialog } from './CancelOrderDialog';
import { fiadoDetailActions } from './fiado-detail-actions';
import { FiadoDialogs } from './FiadoDialogs';
import { FiadoDueRows } from './FiadoDueRows';
import { fiadoTargetOfOrder } from './fiado-labels';
import {
  isOpenAccount,
  matchesCriteria,
  newestFirst,
  showsFiadoDue,
  type OrderCriteria,
} from './order-filters';
import { useFiadoDialogs, type FiadoDialogsState } from './use-fiado-dialogs';
import { OrderDetails } from './OrderDetails';
import { OrderFilters } from './OrderFilters';
import { OrderRow } from './OrderRow';
import { ReceiveOpenAccountDialog } from './ReceiveOpenAccountDialog';
import { useNow } from './use-now';
import { useReprint } from './use-reprint';
import type { CashDay } from './use-cash-day';
import { useOrderActions, type OrderActions } from './use-order-actions';
import {
  useOrderListDialogs,
  type OrderListDialogs,
} from './use-order-list-dialogs';

interface OrderListProps {
  cash: CashApi;
  day: CashDay;
  locked: boolean;
  /** O pedido aberto na comanda: a linha fica destacada (2026-10-15). */
  editingId: number | null;
  onAdd(order: Order): void;
  onEdit(order: Order): void;
  onChanged(): void;
  /** No celular (2026-11-05): o `scrollIntoView` após salvar rola até aqui. */
  sectionRef?: RefObject<HTMLElement | null>;
  /** O filtro mora na tela do caixa (card 8): o "A pagar" do topo leva direto a ele. */
  filter: OrderCriteria;
  onFilterChange(filter: OrderCriteria): void;
}

export interface OrderTableProps {
  orders: Order[];
  /** Fiados de outras noites a cobrar nesta (só em Todos e A pagar). */
  due: FiadoDueOrder[];
  day: CashDay;
  locked: boolean;
  editingId: number | null;
  now: Date;
  actions: OrderActions;
  fiado: FiadoDialogsState;
  dialogs: OrderListDialogs;
  onAdd(order: Order): void;
  onEdit(order: Order): void;
  onReprint(order: Order): void;
  /** Só no layout novo: a tecla da etapa na linha. */
  stepKey?(order: Order): ReactNode;
}

function OrderTableHead() {
  return (
    <thead>
      <tr>
        <th>#</th>
        <th>Cliente</th>
        <th>Itens</th>
        <th>Status</th>
        <th className="num">Valor</th>
        <th />
      </tr>
    </thead>
  );
}

/**
 * A tabela da lista, já filtrada; o layout novo (2026-12-23) usa a mesma.
 *
 * @example <OrderTable orders={newestFirst(day.orders)} due={day.fiadoDue} … />
 */
export function OrderTable(props: OrderTableProps) {
  const { orders, due, day, locked, fiado, dialogs } = props;
  if (orders.length === 0 && due.length === 0)
    return <p className="page-message">Nenhum pedido neste filtro.</p>;
  // Receber o A pagar (card 8) ou o fiado: a tecla Receber da linha chama isto.
  const receive = (order: Order) => {
    if (isOpenAccount(order)) return dialogs.setReceivingOpen(order);
    const target = fiadoTargetOfOrder(order, day.closing.businessDate);
    if (target) fiado.receive(target);
  };
  return (
    <div className="table-scroll">
      <table className="table table-stack">
        <OrderTableHead />
        <FiadoDueRows
          due={due}
          today={day.closing.businessDate}
          locked={locked}
          onReceive={fiado.receive}
          onReschedule={fiado.reschedule}
        />
        <tbody>
          {orders.map((order) => (
            <OrderRow
              key={order.id}
              order={order}
              day={day}
              locked={locked}
              editing={order.id === props.editingId}
              now={props.now}
              onOpen={dialogs.setViewing}
              onAdd={props.onAdd}
              onEdit={props.onEdit}
              onCancel={dialogs.setCanceling}
              onRestore={props.actions.restore}
              onReprint={props.onReprint}
              onReceive={receive}
              stepKey={props.stepKey}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

export interface OrderListDialogsProps {
  cash: CashApi;
  day: CashDay;
  locked: boolean;
  now: Date;
  actions: OrderActions;
  fiado: FiadoDialogsState;
  dialogs: OrderListDialogs;
  onReprint(order: Order): void;
  onChanged(): void;
}

/** O pop-up do pedido; o fiado dele some com o caixa travado. */
function ViewingDetails(props: OrderListDialogsProps) {
  const { day, locked, fiado, dialogs } = props;
  const viewing = dialogs.viewing;
  if (!viewing) return null;
  const close = () => dialogs.setViewing(null);
  return (
    <OrderDetails
      cash={props.cash}
      order={viewing}
      day={day}
      locked={locked}
      actions={props.actions}
      now={props.now}
      onAdd={dialogs.fromDetails.add}
      onEdit={dialogs.fromDetails.edit}
      onCancel={dialogs.fromDetails.cancel}
      onReceiveOpen={dialogs.fromDetails.receiveOpen}
      onReprint={props.onReprint}
      onClose={close}
      fiado={fiadoDetailActions(
        locked ? null : fiadoTargetOfOrder(viewing, day.closing.businessDate),
        fiado,
        close,
      )}
    />
  );
}

/**
 * As janelas do pedido e do fiado; o Quadro e a Lista do layout novo usam as mesmas.
 *
 * @example <OrderListWindows {...shared} onReprint={reprint} onChanged={onChanged} />
 */
export function OrderListWindows(props: OrderListDialogsProps) {
  const { cash, day, dialogs } = props;
  return (
    <>
      <FiadoDialogs
        cash={cash}
        day={day}
        state={props.fiado}
        onChanged={props.onChanged}
      />
      {dialogs.receivingOpen && (
        <ReceiveOpenAccountDialog
          cash={cash}
          order={dialogs.receivingOpen}
          methods={day.paymentMethods}
          onReceived={dialogs.receivedOpen}
          onClose={() => dialogs.setReceivingOpen(null)}
        />
      )}
      {dialogs.canceling && (
        <CancelOrderDialog
          cash={cash}
          order={dialogs.canceling}
          onCanceled={dialogs.canceled}
          onClose={() => dialogs.setCanceling(null)}
        />
      )}
      <ViewingDetails {...props} />
    </>
  );
}

/**
 * Pedidos do dia com filtros (Todos, A pagar, pagamento, tipo e status), o status na
 * linha e o pop-up com os preços. Sem paginação: tudo cabe numa tela.
 */
export function OrderList(props: OrderListProps) {
  const { cash, day, locked, filter, onChanged, sectionRef } = props;
  const { onAdd, onEdit, onFilterChange } = props;
  const actions = useOrderActions(cash, onChanged);
  const reprint = useReprint(day);
  const dialogs = useOrderListDialogs(day, props);
  // Um relógio só para a lista e o pop-up: o "há 12 min" anda junto.
  const now = useNow();
  const fiado = useFiadoDialogs();
  // Começo da noite: o fiado previsto para hoje já aparece, mesmo sem pedido lançado.
  if (day.orders.length === 0 && day.fiadoDue.length === 0)
    return (
      <EmptyState
        title="Nenhum pedido neste dia"
        hint="Use o formulário ao lado para lançar o primeiro."
      />
    );
  const shared = { cash, day, locked, now, actions, fiado, dialogs };
  return (
    <div
      className="card card-flush"
      ref={sectionRef as RefObject<HTMLDivElement>}
    >
      <OrderFilters
        orders={day.orders}
        methods={day.paymentMethods}
        dueCount={day.fiadoDue.length}
        active={filter}
        onChange={onFilterChange}
      />
      {/* Com o pop-up aberto, a recusa aparece nele (ao lado da tecla do status). */}
      {actions.error && !dialogs.viewing && (
        <p className="form-error" role="alert">
          {actions.error}
        </p>
      )}
      <OrderTable
        {...shared}
        orders={newestFirst(day.orders).filter((order) =>
          matchesCriteria(order, filter),
        )}
        due={showsFiadoDue(filter) ? day.fiadoDue : []}
        editingId={props.editingId}
        onAdd={onAdd}
        onEdit={onEdit}
        onReprint={reprint}
      />
      <OrderListWindows {...shared} onReprint={reprint} onChanged={onChanged} />
    </div>
  );
}
