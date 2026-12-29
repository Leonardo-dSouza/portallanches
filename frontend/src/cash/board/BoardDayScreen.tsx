import { useState } from 'react';
import type { CashApi } from '../../api/cash-api';
import type { Closing, Order } from '../../api/types';
import { FormError } from '../../components/FormError';
import { formatDateWithWeekday } from '../../history/date-keys';
import { CashHeader, OpenDrawerKey } from '../CashHeader';
import type { TabId } from '../CashTabs';
import { SideTab } from '../ClassicDayScreen';
import { openDrawerAction, tabCountsOf } from '../day-screen-parts';
import type { CashDay } from '../use-cash-day';
import type { DrawerOpening } from '../use-drawer-opening';
import { boardColumns } from './board-columns';
import { BoardOrders, type OrdersView } from './BoardOrders';
import { BoardTabs, UndoLine, type BoardTabId } from './BoardTabs';
import {
  ALL_BOARD_ORDERS,
  matchesBoardList,
  type BoardListCriteria,
} from './list-criteria';
import { openDueSummary } from './open-due';
import { OrderCounters } from './OrderCounters';
import { OrderDesk } from './OrderDesk';
import { useOrderSlots, type OrderSlots } from './use-order-slots';
import { useBoardActions, type BoardActions } from './use-board-actions';
import { useStepLock } from './use-step-lock';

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
  criteria: BoardListCriteria;
  setCriteria(criteria: BoardListCriteria): void;
}

/** A aba aberta e os filtros da Lista; a noite fechada não tem Quadro, e quem estava nele vê a Lista. */
function useBoardNav(props: BoardDayScreenProps): BoardNav {
  const { editExpenseId, initialTab, day } = props;
  const first = initialTab === 'orders' ? 'new' : initialTab;
  const [chosen, setTab] = useState<BoardTabId>(
    editExpenseId === null ? first : 'expenses',
  );
  const closed = day.closing.status === 'CLOSED';
  const tab = closed && chosen === 'board' ? 'list' : chosen;
  const [criteria, setCriteria] = useState(ALL_BOARD_ORDERS);
  return { tab, setTab, criteria, setCriteria };
}

/**
 * Novo pedido e o Quadro não mostram a data nem o Atualizar: são sempre da noite de hoje e se
 * atualizam sozinhos. Em outra noite o aviso volta em todas as abas.
 */
function needsHeader({ tab }: BoardNav, date: string | null): boolean {
  if (date !== null) return true;
  return tab !== 'new' && tab !== 'board';
}

/** Novo pedido e o quadro ocupam a janela inteira, sem rolar a página. */
function fillsScreen({ tab }: BoardNav, day: CashDay): boolean {
  if (tab === 'new') return day.closing.status === 'OPEN';
  return tab === 'board';
}

const showsOrders = (tab: BoardTabId): tab is OrdersView =>
  tab === 'board' || tab === 'list';

/** Na Lista o Desfazer fica na linha; só sobe para o topo quando o filtro esconde o pedido. */
function showsUndoOnTop(
  { tab, criteria }: BoardNav,
  day: CashDay,
  { lastStep }: BoardActions,
): boolean {
  if (tab !== 'list') return tab === 'board';
  const moved = day.orders.find((order) => order.id === lastStep?.orderId);
  return moved !== undefined && !matchesBoardList(moved, criteria);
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
      closed={day.closing.status === 'CLOSED'}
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
      {nav.tab === 'new' && day.closing.status === 'OPEN' && (
        <OrderCounters day={day} onOpenBoard={() => nav.setTab('board')} />
      )}
      {showsUndoOnTop(nav, day, actions) && (
        <UndoLine step={actions.lastStep} onUndo={actions.undo} />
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
  return (
    <CashHeader
      day={day}
      isToday={date === null}
      today={screen.today}
      onRefresh={screen.onChanged}
      onPickDate={screen.onPickDate}
      onShowOpenAccounts={() => nav.setTab('board')}
      onOpenDrawer={openDrawerAction(screen.opening)}
      // Na Lista o filtro A pagar, logo abaixo, já diz o número.
      openSummary={
        nav.tab === 'list' ? null : openDueSummary(day.orders, day.fiadoDue)
      }
    />
  );
}

function TabPanel(props: PartProps & { slots: OrderSlots }) {
  const { screen, nav, actions, slots } = props;
  const { cash, day, onChanged, date, today } = screen;
  const { onClosed, editExpenseId } = screen;
  const { target } = slots;
  const { tab } = nav;
  if (tab === 'new') return null;
  if (showsOrders(tab)) {
    const inForm = (start: OrderSlots['startEdit']) => (order: Order) => {
      start(order, tab);
      nav.setTab('new');
    };
    return (
      <BoardOrders
        {...{ cash, day, actions, onChanged }}
        view={tab}
        criteria={nav.criteria}
        onCriteriaChange={nav.setCriteria}
        editingId={target.mode === 'new' ? null : target.order.id}
        onAdd={inForm(slots.startAdd)}
        onEdit={inForm(slots.startEdit)}
        onShowList={() => nav.setTab('list')}
        onNewOrder={() => nav.setTab('new')}
      />
    );
  }
  const shared = { cash, day, onChanged };
  return (
    <SideTab tab={tab} {...{ shared, onClosed, date, today, editExpenseId }} />
  );
}

/**
 * O Caixa no layout novo (2026-12-23): tirar pedido numa aba e acompanhar noutra, cada uma com a
 * tela inteira.
 */
export function BoardDayScreen(screen: BoardDayScreenProps) {
  const nav = useBoardNav(screen);
  const actions = useBoardActions(screen.cash, screen.onChanged, useStepLock());
  const night = screen.day.closing.businessDate;
  const slots = useOrderSlots(night);
  return (
    <section
      className="cash-screen board-screen"
      data-fill={fillsScreen(nav, screen.day) || undefined}
    >
      <TopRow {...{ screen, nav, actions }} />
      <NightTitle {...{ screen, nav }} />
      <FormError message={screen.error} />
      {/* A noite na chave: de madrugada o "hoje" vira sem remontar a tela (regressão 2026-12-21). */}
      <div className="board-panel">
        {/* Fora da troca de abas: o pedido pela metade espera o caixa voltar. */}
        <OrderDesk
          screen={screen}
          slots={slots}
          visible={nav.tab === 'new'}
          onLeave={nav.setTab}
        />
        <TabPanel key={night} {...{ screen, nav, actions, slots }} />
      </div>
    </section>
  );
}
