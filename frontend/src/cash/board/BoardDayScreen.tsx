import { useState } from 'react';
import type { CashApi } from '../../api/cash-api';
import type { Closing, Order } from '../../api/types';
import { FormError } from '../../components/FormError';
import { formatDateWithWeekday } from '../../history/date-keys';
import { CashHeader, OpenDrawerKey } from '../CashHeader';
import type { TabId } from '../CashTabs';
import { SideTab } from '../ClassicDayScreen';
import { ClosedNotice } from '../ClosedNotice';
import { openDrawerAction, tabCountsOf } from '../day-screen-parts';
import { OrderForm } from '../OrderForm';
import type { CashDay } from '../use-cash-day';
import type { DrawerOpening } from '../use-drawer-opening';
import { useOrdersTabForm, type OrdersTabForm } from '../use-orders-tab-form';
import { boardColumns } from './board-columns';
import { BoardOrders, type OrdersView } from './BoardOrders';
import { BoardTabs, UndoLine, ViewKey, type BoardTabId } from './BoardTabs';
import { ALL_BOARD_ORDERS, type BoardListCriteria } from './list-criteria';
import { useBoardActions, type BoardActions } from './use-board-actions';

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

interface BoardNav {
  tab: BoardTabId;
  setTab(tab: BoardTabId): void;
  view: OrdersView;
  setView(view: OrdersView): void;
  criteria: BoardListCriteria;
  setCriteria(criteria: BoardListCriteria): void;
}

/** A aba aberta e, na aba Quadro, se mostra o quadro ou a lista (a noite fechada só tem lista). */
function useBoardNav(props: BoardDayScreenProps): BoardNav {
  const { editExpenseId, initialTab, day } = props;
  const first = initialTab === 'orders' ? 'new' : initialTab;
  const [tab, setTab] = useState<BoardTabId>(
    editExpenseId === null ? first : 'expenses',
  );
  const [chosen, setView] = useState<OrdersView>('board');
  const view = day.closing.status === 'CLOSED' ? 'list' : chosen;
  const [criteria, setCriteria] = useState(ALL_BOARD_ORDERS);
  return { tab, setTab, view, setView, criteria, setCriteria };
}

/**
 * Novo pedido e o Quadro não mostram a data nem o Atualizar: são sempre da noite de hoje e se
 * atualizam sozinhos. Em outra noite o aviso volta em todas as abas.
 */
function needsHeader({ tab, view }: BoardNav, date: string | null): boolean {
  if (date !== null) return true;
  return tab !== 'new' && !(tab === 'board' && view === 'board');
}

interface PartProps {
  screen: BoardDayScreenProps;
  nav: BoardNav;
  actions: BoardActions;
}

function TopRow({ screen, nav, actions }: PartProps) {
  const { day, date, opening } = screen;
  const { delivery, counter } = boardColumns(day.orders);
  const { expenses, staff, fiado } = tabCountsOf(day);
  const board = delivery.length + counter.length;
  // Zero não ocupa lugar: a linha das abas ainda leva as teclas do canto direito.
  const some = (count: number) => count || undefined;
  return (
    <BoardTabs
      active={nav.tab}
      counts={{
        board,
        expenses: some(expenses),
        staff: some(staff),
        fiado: some(fiado),
      }}
      onSelect={nav.setTab}
    >
      {!needsHeader(nav, date) && (
        <OpenDrawerKey onOpen={openDrawerAction(opening)} />
      )}
      {nav.tab === 'board' && (
        <UndoLine step={actions.lastStep} onUndo={actions.undo} />
      )}
      {nav.tab === 'board' && day.closing.status === 'OPEN' && (
        <ViewKey view={nav.view} onChange={nav.setView} />
      )}
    </BoardTabs>
  );
}

function NightTitle({ screen, nav }: Omit<PartProps, 'actions'>) {
  const { day, date } = screen;
  if (!needsHeader(nav, date))
    return (
      <h1 className="sr-only">
        Caixa de {formatDateWithWeekday(day.closing.businessDate)}
      </h1>
    );
  const showReceivables = () => {
    nav.setView('board');
    nav.setTab('board');
  };
  return (
    <CashHeader
      day={day}
      isToday={date === null}
      today={screen.today}
      onRefresh={screen.onChanged}
      onPickDate={screen.onPickDate}
      onShowOpenAccounts={showReceivables}
      onOpenDrawer={openDrawerAction(screen.opening)}
    />
  );
}

function NewOrderPanel({
  screen,
  form,
}: {
  screen: BoardDayScreenProps;
  form: OrdersTabForm;
}) {
  const { cash, day, onChanged, reload } = screen;
  if (day.closing.status === 'CLOSED')
    return (
      <ClosedNotice
        what="pedidos"
        closing={day.closing}
        onReopened={onChanged}
      />
    );
  return (
    <OrderForm
      key={form.formKey}
      cash={cash}
      day={day}
      editing={form.editing}
      adding={form.adding}
      onSaved={form.saved}
      onReloadMenu={async () => (await reload())?.menu ?? null}
      onCancelEdit={form.cancel}
    />
  );
}

function TabPanel({ screen, nav, actions }: PartProps) {
  const { cash, day, onChanged, date, today } = screen;
  const { onClosed, editExpenseId } = screen;
  const form = useOrdersTabForm(onChanged);
  const inForm = (start: (order: Order) => void) => (order: Order) => {
    start(order);
    nav.setTab('new');
  };
  if (nav.tab === 'new') return <NewOrderPanel screen={screen} form={form} />;
  if (nav.tab === 'board')
    return (
      <BoardOrders
        {...{ cash, day, actions, onChanged }}
        view={nav.view}
        criteria={nav.criteria}
        onCriteriaChange={nav.setCriteria}
        editingId={form.editingId}
        onAdd={inForm(form.startAdd)}
        onEdit={inForm(form.startEdit)}
        onShowList={() => nav.setView('list')}
      />
    );
  const shared = { cash, day, onChanged };
  return (
    <SideTab
      tab={nav.tab}
      {...{ shared, onClosed, date, today, editExpenseId }}
    />
  );
}

/**
 * O Caixa no layout novo (2026-12-23): tirar pedido numa aba e acompanhar noutra, cada uma com a
 * tela inteira.
 */
export function BoardDayScreen(screen: BoardDayScreenProps) {
  const nav = useBoardNav(screen);
  const actions = useBoardActions(screen.cash, screen.onChanged);
  const fills = nav.tab === 'board' && nav.view === 'board';
  return (
    <section
      className="cash-screen board-screen"
      data-fill={fills || undefined}
    >
      <TopRow {...{ screen, nav, actions }} />
      <NightTitle {...{ screen, nav }} />
      <FormError message={screen.error} />
      {/* A noite na chave: de madrugada o "hoje" vira sem remontar a tela (regressão 2026-12-21). */}
      <div key={screen.day.closing.businessDate} className="board-panel">
        <TabPanel {...{ screen, nav, actions }} />
      </div>
    </section>
  );
}
