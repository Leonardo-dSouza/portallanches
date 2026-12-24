import type { Order } from '../../api/types';
import { useAutoPrint } from '../../print/use-auto-print';
import { ClosedNotice } from '../ClosedNotice';
import type { BoardDayScreenProps } from './BoardDayScreen';
import { orderContent } from './order-content';
import { OrderSlot } from './OrderSlot';
import type { OrdersView } from './BoardOrders';
import type { OrderSlots } from './use-order-slots';

/** Recebido, editado ou cancelado depois que a edição abriu. */
function changedSince(opened: Order, orders: Order[]): boolean {
  const current = orders.find((order) => order.id === opened.id);
  return !current || orderContent(current) !== orderContent(opened);
}

interface OrderDeskProps {
  screen: BoardDayScreenProps;
  slots: OrderSlots;
  /** A aba Novo pedido está aberta. */
  visible: boolean;
  /** Salvou ou cancelou uma edição: volta para o Quadro ou a Lista. */
  onLeave(to: OrdersView): void;
}

/**
 * As comandas da noite: a do pedido novo, sempre montada, e a da edição por cima dela. A noite na
 * chave descarta o pedido guardado quando ela vira.
 *
 * @example <OrderDesk screen={screen} slots={slots} visible={tab === 'new'} onLeave={showView} />
 */
export function OrderDesk({ screen, slots, visible, onLeave }: OrderDeskProps) {
  const { cash, day, onChanged, reload } = screen;
  const printSwitch = useAutoPrint();
  const { closing } = day;
  const { target } = slots;
  if (closing.status === 'CLOSED')
    return visible ? (
      <ClosedNotice what="pedidos" closing={closing} onReopened={onChanged} />
    ) : null;
  const leave = () => {
    const from = slots.finish();
    if (from) onLeave(from);
  };
  const saved = () => {
    leave();
    onChanged();
  };
  const onReloadMenu = async () => (await reload())?.menu ?? null;
  const shared = { cash, day, onSaved: saved, onReloadMenu, printSwitch };
  const night = closing.businessDate;
  return (
    <>
      <OrderSlot
        key={night}
        {...shared}
        editing={null}
        visible={visible && target.mode === 'new'}
        onSaved={onChanged}
        onCancelEdit={() => undefined}
      />
      {target.mode !== 'new' && (
        <OrderSlot
          // O conteúdo na chave: editar de novo um pedido que mudou abre o atual, não o guardado.
          key={`${night}-${target.mode}-${orderContent(target.order)}`}
          {...shared}
          editing={target.mode === 'edit' ? target.order : null}
          adding={target.mode === 'add' ? target.order : null}
          visible={visible}
          outdated={changedSince(target.order, day.orders)}
          onCancelEdit={leave}
        />
      )}
    </>
  );
}
