import { useMemo, useState } from 'react';
import { useApi } from '../api/api-context';
import { createCashApi } from '../api/cash-api';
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
import { useCashDay } from './use-cash-day';
import { useDrawerOpening } from './use-drawer-opening';
import { useAutoRefresh } from './use-auto-refresh';
import { useLiveChanges } from './use-live-changes';
import { isCanceled, type OrderFilter } from './order-filters';

interface CashDayScreenProps {
  /** Data escolhida (`YYYY-MM-DD`) ou `null` para o "hoje" do servidor. */
  date: string | null;
  /** Hoje (`YYYY-MM-DD`), para o calendário marcar o dia e limitar a janela do caixa. */
  today: string;
  onPickDate(date: string | null): void;
  /** Gasto a abrir em edição (link do "Preço a conferir"): começa na aba Gastos. */
  editExpenseId?: number | null;
}

function LoadFailure({
  message,
  date,
  onPickDate,
}: Omit<CashDayScreenProps, 'today'> & { message: string }) {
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

/** Um dia do caixa (pedidos, gastos, relatório); remontado a cada data para não misturar dias. */
export function CashDayScreen({
  date,
  today,
  onPickDate,
  editExpenseId = null,
}: CashDayScreenProps) {
  const api = useApi();
  const cash = useMemo(() => createCashApi(api, date), [api, date]);
  const { day, error, reload } = useCashDay(cash);
  const [tab, setTab] = useState<TabId>(
    editExpenseId === null ? 'orders' : 'expenses',
  );
  // O filtro da lista mora aqui (card 8): o "A pagar" do topo troca a aba e o filtro juntos.
  const [orderFilter, setOrderFilter] = useState<OrderFilter>('all');
  const showOpenAccounts = () => {
    setOrderFilter('open');
    setTab('orders');
  };

  const open = useEventStreamOpener();
  const live = useLiveChanges(() => void reload(), {
    enabled: date === null,
    open,
  });
  // Atualiza automaticamente quando celular e PC usam o caixa ao mesmo tempo (2026-11-05);
  // a partir de 2026-11-24 o SSE avisa na hora, e o polling de 20 s fica só de reserva quando a conexão cai;
  // só para a noite de hoje (date === null); dia passado não recebe polling.
  useAutoRefresh(() => void reload(), {
    enabled: date === null && !live.connected,
  });
  const opening = useDrawerOpening(cash, day?.closing, date === null);
  const { drawerOpeningDefault } = useAppSettings();
  if (!day && error)
    return <LoadFailure message={error} date={date} onPickDate={onPickDate} />;
  if (!day) return <Skeleton label="Carregando…" rows={4} />;
  // As abas lançam pelo caixa com a trava da abertura (hotfix 2026-11-13).
  const props = { cash: opening.cash, day, onChanged: () => void reload() };
  return (
    <section className="cash-screen">
      <CashHeader
        day={day}
        isToday={date === null}
        today={today}
        onRefresh={() => void reload()}
        onPickDate={onPickDate}
        onShowOpenAccounts={showOpenAccounts}
        onOpenDrawer={
          opening.needsOpening && !opening.showDialog ? opening.ask : undefined
        }
      />
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <CashTabs
        active={tab}
        counts={{
          // O cancelado não conta na aba (2026-10-15); fica no filtro Cancelados.
          orders: day.orders.filter((order) => !isCanceled(order)).length,
          expenses: day.expenses.length,
          staff: day.staffConsumptions.length,
          fiado: day.fiadoDebtors.length,
        }}
        onSelect={setTab}
      />
      <div key={tab} className="tab-panel">
        {tab === 'orders' && (
          <OrdersTab
            {...props}
            onReloadDay={reload}
            filter={orderFilter}
            onFilterChange={setOrderFilter}
          />
        )}
        {tab === 'expenses' && (
          <ExpensesTab
            {...props}
            isLive={date === null || date === today}
            today={today}
            initialEditId={editExpenseId}
          />
        )}
        {tab === 'staff' && <StaffConsumptionTab {...props} />}
        {tab === 'fiado' && <FiadoTab {...props} />}
        {tab === 'report' && <ReportTab {...props} />}
      </div>
      {opening.showDialog && (
        // A chave remonta o diálogo quando as configurações chegam depois do dia (o campo
        // nasce com o padrão de fábrica e o valor de Cadastros chega logo em seguida).
        <OpeningDrawerDialog
          key={drawerOpeningDefault}
          cash={cash}
          initialAmount={drawerOpeningDefault}
          onDismiss={opening.dismiss}
          onSaved={() => void reload()}
        />
      )}
    </section>
  );
}
