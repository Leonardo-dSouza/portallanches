import {
  Ban,
  CalendarClock,
  HandCoins,
  ListPlus,
  Pencil,
  Printer,
} from 'lucide-react';
import type { CashApi } from '../api/cash-api';
import { formatMoney, moneyToCents } from '../api/money';
import type { Order } from '../api/types';
import { Dialog } from '../components/Dialog';
import { formatAddress } from './address';
import { minusMoney } from './discount/discount-labels';
import type { FiadoDetailActions } from './fiado-detail-actions';
import { ItemsTable } from './ItemsTable';
import { treeOfOrderItems } from './item-tree';
import {
  carryOf,
  describeOrder,
  orderTitle,
  paymentText,
} from './order-description';
import { isCanceled, isOpenAccount } from './order-filters';
import { OrderHistory } from './OrderHistory';
import { OrderStatusControl } from './OrderStatusControl';
import type { OrderActions } from './use-order-actions';
import { formatOrderTime } from './order-time';
import { DeliveryCodeKeys } from './DeliveryCodeKeys';
import { DiningTag } from './DiningTag';
import { Figure } from './PaymentFigures';
import { isSplitOrder } from './split-payment';
import { SplitPartFigures } from './SplitPartsView';
import type { CashDay } from './use-cash-day';

interface OrderDetailsProps {
  cash: CashApi;
  order: Order;
  day: CashDay;
  /** Dia fechado: só mostra, sem o Editar nem o status. */
  locked: boolean;
  /** Mudar o status é aqui (2026-10-16), não na lista. */
  actions: OrderActions;
  now: Date;
  onAdd?(order: Order): void;
  onEdit(order: Order): void;
  onCancel(order: Order): void;
  onReprint(order: Order): void;
  /** Receber o A pagar sem abrir o Editar (card 8, 2026-11-08). */
  onReceiveOpen?(order: Order): void;
  onClose(): void;
  /** Fiado com algo a pagar (2026-10-27): Receber pagamento e Reagendar pagamento no rodapé. */
  fiado?: FiadoDetailActions;
  /** Pedido de outra noite (aba Fiado): "Noite de dom 20/09" antes da hora do lançamento. */
  nightLabel?: string;
}

/** Cliente da entrega: endereço com número, referência e bairro (o telefone saiu em 2026-11-21). */
function CustomerFigures({ order, day }: { order: Order; day: CashDay }) {
  const { neighborhood } = describeOrder(order, day);
  return (
    <dl className="report order-details-customer">
      <Figure
        label="Endereço"
        value={formatAddress(order.customerStreet ?? '—', order.customerNumber)}
      />
      {order.customerReference && (
        <Figure label="Referência" value={order.customerReference} />
      )}
      <Figure label="Bairro" value={neighborhood} />
    </dl>
  );
}

function OrderItems({ order, day }: { order: Order; day: CashDay }) {
  if (order.items.length === 0)
    return (
      <p className="hint">Pedido importado da planilha, só com o valor.</p>
    );
  return <ItemsTable rows={treeOfOrderItems(order.items)} menu={day.menu} />;
}

/** @example discountLabel('aniversário') // 'Desconto (aniversário)' */
const discountLabel = (reason: string | null) =>
  reason ? `Desconto (${reason})` : 'Desconto';

function OrderTotals({ order, day }: { order: Order; day: CashDay }) {
  return (
    <dl className="report order-details-totals">
      {order.discount && (
        <Figure
          label={discountLabel(order.discount.reason)}
          value={minusMoney(moneyToCents(order.discount.total))}
        />
      )}
      {order.type === 'DELIVERY' && order.deliveryFee && (
        <Figure
          label="Taxa de entrega"
          value={formatMoney(order.deliveryFee)}
        />
      )}
      <Figure label="Total" value={formatMoney(order.amount)} />
      {isSplitOrder(order) ? (
        <SplitPartFigures order={order} methods={day.paymentMethods} />
      ) : (
        <Figure label="Pagamento" value={paymentText(order, day)} />
      )}
      {order.changeFor && (
        <Figure
          label="Troco para"
          value={`${formatMoney(order.changeFor)} (levar ${formatMoney(carryOf({ ...order, changeFor: order.changeFor }, day.paymentMethods))})`}
        />
      )}
    </dl>
  );
}

/** A noite (quando é de outra), a hora do lançamento e o cancelamento, abaixo do título. */
function OrderMoment({ order, night }: { order: Order; night?: string }) {
  return (
    <p className="order-details-moment">
      {order.type === 'COUNTER' && (
        <>
          <DiningTag option={order.diningOption} />{' '}
        </>
      )}
      {night && `Noite de ${night} · `}
      Lançado às {formatOrderTime(order.createdAt)}
      {order.canceledAt && ` · Cancelado: ${order.cancelReason}`}
    </p>
  );
}

/** As teclas com nome do fiado (2026-10-27): para quem não conhece o sistema, sem ícone solto. */
function FiadoKeys({ fiado }: { fiado: FiadoDetailActions }) {
  return (
    <>
      <button type="button" className="button" onClick={fiado.onReceive}>
        <HandCoins aria-hidden />
        Receber pagamento
      </button>
      <button
        type="button"
        className="button button-secondary"
        onClick={fiado.onReschedule}
      >
        <CalendarClock aria-hidden />
        Reagendar pagamento
      </button>
    </>
  );
}

/** O Receber do A pagar, na noite aberta (card 8): primeiro do rodapé, como o do fiado. */
function OpenAccountKey(props: OrderDetailsProps) {
  const { order, locked, onReceiveOpen } = props;
  if (locked || !onReceiveOpen || !isOpenAccount(order) || isCanceled(order))
    return null;
  return (
    <button
      type="button"
      className="button"
      onClick={() => onReceiveOpen(order)}
    >
      <HandCoins aria-hidden />
      Receber pagamento
    </button>
  );
}

/** Na noite aberta, com o pedido valendo: Adicionar item (onde a tela deixa), Editar e Cancelar. */
function NightOrderKeys({ order, onAdd, onEdit, onCancel }: OrderDetailsProps) {
  return (
    <>
      {onAdd && (
        <button
          type="button"
          className="button button-secondary"
          onClick={() => onAdd(order)}
        >
          <ListPlus aria-hidden />
          Adicionar item
        </button>
      )}
      <button
        type="button"
        className="button button-secondary"
        onClick={() => onEdit(order)}
      >
        <Pencil aria-hidden />
        Editar pedido
      </button>
      <button
        type="button"
        className="button-ghost button-danger"
        onClick={() => onCancel(order)}
      >
        <Ban aria-hidden />
        Cancelar pedido
      </button>
    </>
  );
}

/** Rodapé: as teclas do fiado ou do A pagar, Reimprimir e, na noite aberta, Editar e Cancelar. */
function DetailActions(props: OrderDetailsProps) {
  const { order, locked, onReprint } = props;
  const canceled = order.canceledAt !== null;
  return (
    <div className="dialog-actions">
      {props.fiado && !canceled && <FiadoKeys fiado={props.fiado} />}
      <OpenAccountKey {...props} />
      {!canceled && (
        <button
          type="button"
          className="button button-secondary"
          onClick={() => onReprint(order)}
        >
          <Printer aria-hidden />
          Reimprimir
        </button>
      )}
      {!locked && !canceled && <NightOrderKeys {...props} />}
    </div>
  );
}

/**
 * Pop-up do pedido (pedido do usuário, 2026-10-10): todos os itens com unitário e total, os
 * adicionais com o preço deles, o cliente da entrega, a taxa, o total e o pagamento.
 */
export function OrderDetails(props: OrderDetailsProps) {
  const { cash, order, day, locked, onClose } = props;
  const canceled = order.canceledAt !== null;
  const status = canceled ? null : (
    <OrderStatusControl
      order={order}
      actions={props.actions}
      locked={locked}
      now={props.now}
    />
  );
  return (
    <Dialog title={orderTitle(order)} onClose={onClose}>
      <OrderMoment order={order} night={props.nightLabel} />
      {status}
      <DeliveryCodeKeys order={order} />
      {order.type === 'DELIVERY' && <CustomerFigures order={order} day={day} />}
      <OrderItems order={order} day={day} />
      <OrderTotals order={order} day={day} />
      <OrderHistory
        cash={cash}
        orderId={order.id}
        methods={day.paymentMethods}
      />
      <DetailActions {...props} />
    </Dialog>
  );
}
