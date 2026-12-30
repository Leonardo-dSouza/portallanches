import { useMemo } from 'react';
import { useApi } from '../api/api-context';
import { createCashApi, type CashApi } from '../api/cash-api';
import { useEventStreamOpener } from '../api/event-stream-context';
import { useOwnShellBar } from '../components/shell-bar-context';
import { Skeleton } from '../components/Skeleton';
import { useAppSettings } from '../settings/app-settings-context';
import { useCashLayout } from '../cash-layout/cash-layout-context';
import {
  BoardDayScreen,
  type BoardDayScreenProps,
} from './board/BoardDayScreen';
import { BoardErrorBoundary } from './board/BoardErrorBoundary';
import type { TabId } from './CashTabs';
import { ClassicDayScreen } from './ClassicDayScreen';
import { OpeningDrawerDialog } from './OpeningDrawerDialog';
import { useCashDay } from './use-cash-day';
import { closedNightToKeep } from './closed-night';
import type { Closing } from '../api/types';
import { useDrawerOpening } from './use-drawer-opening';
import { useAutoRefresh } from './use-auto-refresh';
import { useLiveChanges } from './use-live-changes';

interface CashDayScreenProps {
  /** Data escolhida (`YYYY-MM-DD`) ou `null` para o "hoje" do servidor. */
  date: string | null;
  /** Hoje (`YYYY-MM-DD`), para o calendário marcar o dia e limitar a janela do caixa. */
  today: string;
  /** `tab` é a aba em que a tela do dia escolhido abre (sem ela, Pedidos). */
  onPickDate(date: string | null, tab?: TabId): void;
  /** Aba inicial: fechar de madrugada remonta a tela e segue no Relatório (2026-12-21). */
  initialTab?: TabId;
  /** Gasto a abrir em edição (link do "Preço a conferir"): começa na aba Gastos. */
  editExpenseId?: number | null;
}

function LoadFailure({
  message,
  date,
  onPickDate,
}: Pick<CashDayScreenProps, 'date' | 'onPickDate'> & { message: string }) {
  return (
    <div className="form-error" role="alert">
      <p>{message}</p>
      {date !== null && (
        <button
          type="button"
          className="button-ghost"
          onClick={() => onPickDate(null)}
        >
          Voltar para hoje
        </button>
      )}
    </div>
  );
}

function useDayRefresh(date: string | null, refresh: () => void) {
  const open = useEventStreamOpener();
  const live = useLiveChanges(refresh, { enabled: date === null, open });
  // Atualiza automaticamente quando celular e PC usam o caixa ao mesmo tempo (2026-11-05);
  // a partir de 2026-11-24 o SSE avisa na hora, e o polling de 20 s fica só de reserva quando a conexão cai;
  // só para a noite de hoje (date === null); dia passado não recebe polling.
  useAutoRefresh(refresh, { enabled: date === null && !live.connected });
}

/** Depois de fechar: fica na noite fechada se o "hoje" do servidor virou; senão, só recarrega. */
function useNightClosed(
  cash: CashApi,
  { date, onPickDate }: Pick<CashDayScreenProps, 'date' | 'onPickDate'>,
  refresh: () => void,
) {
  return async (closed: Closing) => {
    if (date !== null) return refresh();
    const night = await closedNightToKeep(cash, closed);
    if (night === null) return refresh();
    onPickDate(night, 'report');
  };
}

function OpeningDialog({
  cash,
  opening,
  onSaved,
}: {
  cash: CashApi;
  opening: ReturnType<typeof useDrawerOpening>;
  onSaved(): void;
}) {
  const { drawerOpeningDefault } = useAppSettings();
  // A chave remonta o diálogo quando as configurações chegam depois do dia (o campo
  // nasce com o padrão de fábrica e o valor de Cadastros chega logo em seguida).
  return (
    <OpeningDrawerDialog
      key={drawerOpeningDefault}
      cash={cash}
      initialAmount={drawerOpeningDefault}
      onDismiss={opening.dismiss}
      onSaved={onSaved}
    />
  );
}

/** Sem a barra de cima já ao carregar: ela aparecia e sumia a cada troca de data. */
function BoardLoading() {
  useOwnShellBar();
  return <Skeleton label="Carregando…" rows={4} />;
}

function NightLoading() {
  const { layout } = useCashLayout();
  if (layout === 'board') return <BoardLoading />;
  return <Skeleton label="Carregando…" rows={4} />;
}

/** A noite no layout escolhido neste computador (2026-12-23); o antigo é o padrão. */
function NightScreen(props: BoardDayScreenProps) {
  const { layout } = useCashLayout();
  if (layout === 'classic') return <ClassicDayScreen {...props} />;
  return (
    <BoardErrorBoundary>
      <BoardDayScreen {...props} />
    </BoardErrorBoundary>
  );
}

/** Um dia do caixa (pedidos, gastos, relatório); remontado a cada data para não misturar dias. */
export function CashDayScreen({
  date,
  today,
  onPickDate,
  initialTab = 'orders',
  editExpenseId = null,
}: CashDayScreenProps) {
  const api = useApi();
  const cash = useMemo(() => createCashApi(api, date), [api, date]);
  const { day, error, reload } = useCashDay(cash);
  const refresh = () => void reload();
  useDayRefresh(date, refresh);
  const nightClosed = useNightClosed(cash, { date, onPickDate }, refresh);
  const onClosed = (closed: Closing) => void nightClosed(closed);
  const opening = useDrawerOpening(cash, day?.closing, date === null);
  if (!day && error)
    return <LoadFailure message={error} date={date} onPickDate={onPickDate} />;
  if (!day) return <NightLoading />;
  // As abas lançam pelo caixa com a trava da abertura (hotfix 2026-11-13).
  const night = { cash: opening.cash, day, error, date, today, reload };
  const actions = { onChanged: refresh, onPickDate, onClosed };
  return (
    <>
      <NightScreen
        {...{ ...night, ...actions, opening, initialTab, editExpenseId }}
      />
      {opening.showDialog && (
        <OpeningDialog cash={cash} opening={opening} onSaved={refresh} />
      )}
    </>
  );
}
