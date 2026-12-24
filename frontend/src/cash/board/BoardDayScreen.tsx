import type { CashApi } from '../../api/cash-api';
import type { Closing } from '../../api/types';
import { formatDateWithWeekday } from '../../history/date-keys';
import type { TabId } from '../CashTabs';
import type { CashDay } from '../use-cash-day';
import type { DrawerOpening } from '../use-drawer-opening';

export interface BoardDayScreenProps {
  /** Já com a trava da abertura do caixa. */
  cash: CashApi;
  day: CashDay;
  /** A última atualização falhou (o dia mostrado é o de antes). */
  error: string | null;
  date: string | null;
  today: string;
  onChanged(): void;
  reload(): Promise<CashDay | null>;
  onPickDate(date: string | null, tab?: TabId): void;
  onClosed(closed: Closing): void;
  opening: DrawerOpening;
  initialTab: TabId;
  editExpenseId: number | null;
}

/** O Caixa no layout novo (2026-12-23): Novo pedido, Quadro e as outras abas. */
export function BoardDayScreen({ day }: BoardDayScreenProps) {
  return (
    <section className="cash-screen board-screen">
      <h1>Caixa de {formatDateWithWeekday(day.closing.businessDate)}</h1>
    </section>
  );
}
