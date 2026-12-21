import { useMemo, useState } from 'react';
import { useApi } from '../api/api-context';
import { createCashApi, type CashApi } from '../api/cash-api';
import { useEventStreamOpener } from '../api/event-stream-context';
import { Skeleton } from '../components/Skeleton';
import { useAppSettings } from '../settings/app-settings-context';
import { CashHeader } from './CashHeader';
import { CashTabs, type TabId } from './CashTabs';
import { ExpensesTab } from './ExpensesTab';
import { OpeningDrawerDialog } from './OpeningDrawerDialog';
import { OrdersTab } from './OrdersTab';
import { ReportTab } from './ReportTab';
import { StaffConsumptionTab } from '../staff-consumption/StaffConsumptionTab';
import { FiadoTab } from '../fiado/FiadoTab';
import { useCashDay, type CashDay } from './use-cash-day';
import { closedNightToKeep } from './closed-night';
import type { Closing } from '../api/types';
import { useDrawerOpening } from './use-drawer-opening';
import { useAutoRefresh } from './use-auto-refresh';
import { useLiveChanges } from './use-live-changes';
import {
  ALL_ORDERS,
  isCanceled,
  OPEN_ACCOUNTS,
  type OrderCriteria,
} from './order-filters';
import { FormError } from '../components/FormError';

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

/** A aba aberta e o filtro da lista de pedidos. */
function useCashTabs(editExpenseId: number | null, initialTab: TabId) {
  const [tab, setTab] = useState<TabId>(
    editExpenseId === null ? initialTab : 'expenses',
  );
  // O filtro da lista mora aqui (card 8): o "A pagar" do topo troca a aba e o filtro juntos.
  const [orderFilter, setOrderFilter] = useState<OrderCriteria>(ALL_ORDERS);
  const showOpenAccounts = () => {
    setOrderFilter(OPEN_ACCOUNTS);
    setTab('orders');
  };
  return { tab, setTab, orderFilter, setOrderFilter, showOpenAccounts };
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

function tabCountsOf(day: CashDay) {
  return {
    // O cancelado não conta na aba (2026-10-15); fica no filtro Cancelados.
    orders: day.orders.filter((order) => !isCanceled(order)).length,
    expenses: day.expenses.length,
    staff: day.staffConsumptions.length,
    fiado: day.fiadoDebtors.length,
  };
}

interface CashTabPanelProps extends Pick<CashDayScreenProps, 'date' | 'today'> {
  tabs: ReturnType<typeof useCashTabs>;
  shared: { cash: CashApi; day: CashDay; onChanged(): void };
  reload(): Promise<CashDay | null>;
  onClosed(closed: Closing): void;
  editExpenseId: number | null;
}

function CashTabPanel({
  tabs,
  shared,
  reload,
  onClosed,
  date,
  today,
  editExpenseId,
}: CashTabPanelProps) {
  const { tab } = tabs;
  return (
    // A tela sem data segue o "hoje" do servidor, que de madrugada vira a noite nova sem remontar
    // a tela: a noite na chave impede o formulário de uma passar para a outra (regressão 2026-12-21).
    <div
      key={`${tab}:${shared.day.closing.businessDate}`}
      className="tab-panel"
    >
      {tab === 'orders' && (
        <OrdersTab
          {...shared}
          onReloadDay={reload}
          filter={tabs.orderFilter}
          onFilterChange={tabs.setOrderFilter}
        />
      )}
      {tab === 'expenses' && (
        <ExpensesTab
          {...shared}
          isLive={date === null || date === today}
          today={today}
          initialEditId={editExpenseId}
        />
      )}
      {tab === 'staff' && <StaffConsumptionTab {...shared} />}
      {tab === 'fiado' && <FiadoTab {...shared} />}
      {tab === 'report' && <ReportTab {...shared} onClosed={onClosed} />}
    </div>
  );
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

/** A tecla "Abrir gaveta" do topo só aparece enquanto falta a abertura e a janela está fechada. */
function openDrawerAction(opening: ReturnType<typeof useDrawerOpening>) {
  return opening.needsOpening && !opening.showDialog ? opening.ask : undefined;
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
  const tabs = useCashTabs(editExpenseId, initialTab);
  const refresh = () => void reload();
  useDayRefresh(date, refresh);
  const nightClosed = useNightClosed(cash, { date, onPickDate }, refresh);
  const onClosed = (closed: Closing) => void nightClosed(closed);
  const opening = useDrawerOpening(cash, day?.closing, date === null);
  if (!day && error)
    return <LoadFailure message={error} date={date} onPickDate={onPickDate} />;
  if (!day) return <Skeleton label="Carregando…" rows={4} />;
  // As abas lançam pelo caixa com a trava da abertura (hotfix 2026-11-13).
  const shared = { cash: opening.cash, day, onChanged: refresh };
  return (
    <section className="cash-screen">
      <CashHeader
        day={day}
        isToday={date === null}
        today={today}
        onRefresh={refresh}
        onPickDate={onPickDate}
        onShowOpenAccounts={tabs.showOpenAccounts}
        onOpenDrawer={openDrawerAction(opening)}
      />
      <FormError message={error} />
      <CashTabs
        active={tabs.tab}
        counts={tabCountsOf(day)}
        onSelect={tabs.setTab}
      />
      <CashTabPanel
        {...{ tabs, shared, reload, onClosed, date, today, editExpenseId }}
      />
      {opening.showDialog && (
        <OpeningDialog cash={cash} opening={opening} onSaved={refresh} />
      )}
    </section>
  );
}
