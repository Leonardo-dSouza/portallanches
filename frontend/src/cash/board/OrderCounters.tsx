import type { Order } from '../../api/types';
import { useAppSettings } from '../../settings/app-settings-context';
import { quickCounts } from '../order-filters';
import { useNow } from '../use-now';
import { boardCounts } from './board-columns';

function CounterKey(props: {
  label: string;
  count: number;
  late?: boolean;
  onPress(): void;
}) {
  return (
    <button
      type="button"
      className="board-counter"
      data-late={props.late || undefined}
      title="Abrir o quadro"
      onClick={props.onPress}
    >
      {props.label} <strong>{props.count}</strong>
    </button>
  );
}

/**
 * Os três números da noite no canto da aba Novo pedido; cada um abre o Quadro.
 *
 * @example <OrderCounters orders={day.orders} onOpenBoard={showBoard} />
 */
export function OrderCounters({
  orders,
  onOpenBoard,
}: {
  orders: Order[];
  onOpenBoard(): void;
}) {
  const { orderWaitLimits } = useAppSettings();
  const { preparing, late } = boardCounts(orders, useNow(), orderWaitLimits);
  const { open } = quickCounts(orders, 0);
  return (
    <>
      <CounterKey label="Em preparo" count={preparing} onPress={onOpenBoard} />
      <CounterKey
        label="Atrasado"
        count={late}
        late={late > 0}
        onPress={onOpenBoard}
      />
      <CounterKey label="A pagar" count={open} onPress={onOpenBoard} />
    </>
  );
}
