import { Store, Truck } from 'lucide-react';
import { useAppSettings } from '../../settings/app-settings-context';
import type { CashDay } from '../use-cash-day';
import { boardColumns } from './board-columns';
import type { BoardKeys } from './board-keys';
import { BoardColumn } from './BoardColumn';
import { ReceivablesColumn } from './ReceivablesColumn';

interface BoardViewProps {
  day: CashDay;
  now: Date;
  keys: BoardKeys;
  onShowList(): void;
}

/**
 * O quadro: o que a cozinha faz, separado por tipo, e o dinheiro que falta entrar.
 *
 * @example <BoardView day={day} now={now} keys={keys} onShowList={showList} />
 */
export function BoardView({ day, now, keys, onShowList }: BoardViewProps) {
  const { orderWaitLimits: limits } = useAppSettings();
  const columns = boardColumns(day.orders);
  const shared = { day, now, limits, keys };
  return (
    <div className="board">
      <BoardColumn
        title="Entrega"
        Icon={Truck}
        wide
        empty="Nenhuma entrega em preparo."
        orders={columns.delivery}
        {...shared}
      />
      <BoardColumn
        title="Balcão e iFood"
        Icon={Store}
        empty="Nenhum pedido em preparo."
        orders={columns.counter}
        {...shared}
      />
      <ReceivablesColumn day={day} keys={keys} onShowList={onShowList} />
    </div>
  );
}
