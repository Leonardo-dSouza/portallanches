import { useState } from 'react';
import type { CashApi } from '../api/cash-api';
import type { Closing } from '../api/types';
import { FormError } from '../components/FormError';
import { FiadoTab } from '../fiado/FiadoTab';
import { StaffConsumptionTab } from '../staff-consumption/StaffConsumptionTab';
import type { BoardDayScreenProps } from './board/BoardDayScreen';
import { CashHeader } from './CashHeader';
import { CashTabs, type TabId } from './CashTabs';
import { openDrawerAction, tabCountsOf } from './day-screen-parts';
import { ExpensesTab } from './ExpensesTab';
import { ALL_ORDERS, OPEN_ACCOUNTS, type OrderCriteria } from './order-filters';
import { OrdersTab } from './OrdersTab';
import { ReportTab } from './ReportTab';
import type { CashDay } from './use-cash-day';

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

interface SideTabProps extends Pick<BoardDayScreenProps, 'date' | 'today'> {
  tab: TabId;
  shared: { cash: CashApi; day: CashDay; onChanged(): void };
  onClosed(closed: Closing): void;
  /** Só no layout novo: reabrir fica no Relatório, e não em Gastos e Consumo. */
  onReopened?(): void;
  editExpenseId: number | null;
}

interface CashTabPanelProps extends Pick<
  BoardDayScreenProps,
  'date' | 'today'
> {
  tabs: ReturnType<typeof useCashTabs>;
  shared: { cash: CashApi; day: CashDay; onChanged(): void };
  reload(): Promise<CashDay | null>;
  onClosed(closed: Closing): void;
  editExpenseId: number | null;
}

/**
 * Gastos, Consumo, Fiado e Relatório: iguais nos dois layouts do Caixa.
 *
 * @example <SideTab tab="expenses" shared={{ cash, day, onChanged }} … />
 */
export function SideTab({
  tab,
  shared,
  onClosed,
  onReopened,
  date,
  today,
  editExpenseId,
}: SideTabProps) {
  const canReopen = !onReopened;
  return (
    <>
      {tab === 'expenses' && (
        <ExpensesTab
          {...{ ...shared, canReopen }}
          isLive={date === null || date === today}
          today={today}
          initialEditId={editExpenseId}
        />
      )}
      {tab === 'staff' && <StaffConsumptionTab {...{ ...shared, canReopen }} />}
      {tab === 'fiado' && <FiadoTab {...shared} />}
      {tab === 'report' && (
        <ReportTab {...{ ...shared, onClosed, onReopened }} />
      )}
    </>
  );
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
      <SideTab {...{ tab, shared, onClosed, date, today, editExpenseId }} />
    </div>
  );
}

/** O Caixa como sempre foi: Pedidos com a comanda ao lado da lista, e as outras abas. */
export function ClassicDayScreen(props: BoardDayScreenProps) {
  const { cash, day, error, date, today, opening, editExpenseId } = props;
  const { onChanged, onPickDate, onClosed, reload } = props;
  const tabs = useCashTabs(editExpenseId, props.initialTab);
  const shared = { cash, day, onChanged };
  return (
    <section className="cash-screen">
      <CashHeader
        day={day}
        isToday={date === null}
        today={today}
        onRefresh={onChanged}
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
    </section>
  );
}
