import { useAutoPrint } from '../../print/use-auto-print';
import { ClosedNotice } from '../ClosedNotice';
import type { BoardDayScreenProps } from './BoardDayScreen';
import { OrderSlot } from './OrderSlot';
import type { OrdersView } from './BoardOrders';
import type { OrderSlots } from './use-order-slots';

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
          key={`${night}-${target.mode}-${target.order.id}`}
          {...shared}
          editing={target.mode === 'edit' ? target.order : null}
          adding={target.mode === 'add' ? target.order : null}
          visible={visible}
          onCancelEdit={leave}
        />
      )}
    </>
  );
}
