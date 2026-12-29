import { useAppSettings } from '../../settings/app-settings-context';
import type { CashDay } from '../use-cash-day';
import { useNow } from '../use-now';
import { boardCounts } from './board-columns';
import { openDueSummary } from './open-due';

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
 * @example <OrderCounters day={day} onOpenBoard={showBoard} />
 */
export function OrderCounters({
  day,
  onOpenBoard,
}: {
  day: CashDay;
  onOpenBoard(): void;
}) {
  const { orderWaitLimits } = useAppSettings();
  const { orders, fiadoDue } = day;
  const { preparing, late } = boardCounts(orders, useNow(), orderWaitLimits);
  const open = openDueSummary(orders, fiadoDue).count;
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
