import { formatMoney } from '../../api/money';
import { useAppSettings } from '../../settings/app-settings-context';
import type { CashDay } from '../use-cash-day';
import { useNow } from '../use-now';
import { boardCounts } from './board-columns';
import { openDueSummary } from './open-due';

function CounterKey(props: {
  label: string;
  count: number;
  title: string;
  late?: boolean;
  onPress(): void;
}) {
  return (
    <button
      type="button"
      className="board-counter"
      data-late={props.late || undefined}
      title={props.title}
      onClick={props.onPress}
    >
      {props.label} <strong>{props.count}</strong>
    </button>
  );
}

interface CounterProps {
  day: CashDay;
  onOpenBoard(): void;
}

/**
 * Quantos passaram do prazo. O "Em preparo" saiu daqui (2026-12-29): a aba Quadro já diz o número.
 *
 * @example <LateCounter day={day} onOpenBoard={showBoard} />
 */
export function LateCounter({ day, onOpenBoard }: CounterProps) {
  const { orderWaitLimits } = useAppSettings();
  const { late } = boardCounts(day.orders, useNow(), orderWaitLimits);
  return (
    <CounterKey
      label="Atrasado"
      count={late}
      late={late > 0}
      title="Abrir o quadro"
      onPress={onOpenBoard}
    />
  );
}

/**
 * As contas a receber, com o fiado a cobrar; o valor fica na dica.
 *
 * @example <DueCounter day={day} onOpenBoard={showBoard} />
 */
export function DueCounter({ day, onOpenBoard }: CounterProps) {
  const { count, total } = openDueSummary(day.orders, day.fiadoDue);
  return (
    <CounterKey
      label="A pagar"
      count={count}
      title={`${formatMoney(total)} a receber. Abrir o quadro`}
      onPress={onOpenBoard}
    />
  );
}
