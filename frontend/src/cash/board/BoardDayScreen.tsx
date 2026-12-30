import { useState } from 'react';
import type { CashApi } from '../../api/cash-api';
import type { Closing, Order } from '../../api/types';
import { FormError } from '../../components/FormError';
import { useOwnShellBar } from '../../components/shell-bar-context';
import { ShellCorner } from '../../components/ShellCorner';
import { formatDateWithWeekday } from '../../history/date-keys';
import { OpenDrawerKey } from '../CashHeader';
import type { TabId } from '../CashTabs';
import { SideTab } from '../ClassicDayScreen';
import { openDrawerAction, tabCountsOf } from '../day-screen-parts';
import type { CashDay } from '../use-cash-day';
import type { DrawerOpening } from '../use-drawer-opening';
import { useAppSettings } from '../../settings/app-settings-context';
import { useNow } from '../use-now';
import { boardCounts } from './board-columns';
import { BoardOrders, type OrdersView } from './BoardOrders';
import { BoardTabs, shownTab, UndoLine, type BoardTabId } from './BoardTabs';
import {
  ALL_BOARD_ORDERS,
  matchesBoardList,
  type BoardListCriteria,
} from './list-criteria';
import { NightKeys } from './NightKeys';
import { DueCounter, LateCounter } from './OrderCounters';
import { OrderDesk } from './OrderDesk';
import { OtherNightBar } from './OtherNightBar';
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

/**
 * A aba aberta e os filtros da Lista. O Caixa abre no Quadro (2026-12-29, era Novo pedido) e, na
 * noite fechada, no Relatório.
 */
function useBoardNav(props: BoardDayScreenProps): BoardNav {
  const { editExpenseId, initialTab, day } = props;
  const first = initialTab === 'orders' ? 'board' : initialTab;
  const [chosen, setTab] = useState<BoardTabId>(
    editExpenseId === null ? first : 'expenses',
  );
  const tab = shownTab(chosen, day.closing.status === 'CLOSED');
  const [criteria, setCriteria] = useState(ALL_BOARD_ORDERS);
  return { tab, setTab, criteria, setCriteria };
}

/**
 * Novo pedido e o Quadro não mostram a data nem o Atualizar: são sempre da noite de hoje e se
 * atualizam sozinhos. Em outra noite o aviso volta em todas as abas.
 */
function showsNight({ tab }: BoardNav, date: string | null): boolean {
  if (date !== null) return true;
  return tab !== 'new' && tab !== 'board';
}

/** Novo pedido e o quadro ocupam a janela inteira, sem rolar a página. */
function fillsScreen({ tab }: BoardNav): boolean {
  return tab === 'new' || tab === 'board';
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

/** Quantos há em cada aba; o do Quadro fica vermelho com pedido atrasado. */
function useTabCounts(day: CashDay) {
  const { orderWaitLimits } = useAppSettings();
  const { preparing, late } = boardCounts(
    day.orders,
    useNow(),
    orderWaitLimits,
  );
  const { expenses, staff, fiado } = tabCountsOf(day);
  // Zero não ocupa lugar: a linha das abas ainda leva as teclas do canto direito.
  const some = (count: number) => count || undefined;
  return {
    counts: {
      board: preparing,
      expenses: some(expenses),
      staff: some(staff),
      fiado: some(fiado),
    },
    late: late > 0,
  };
}

/** Só tirando pedido na noite de hoje: o Quadro e a Lista já mostram os números na própria tela. */
function NightCounters({ screen, nav }: Omit<PartProps, 'actions'>) {
  const { day, date } = screen;
  if (nav.tab !== 'new' || date !== null) return null;
  const onOpenBoard = () => nav.setTab('board');
  return (
    <>
      <LateCounter {...{ day, onOpenBoard }} />
      <DueCounter {...{ day, onOpenBoard }} />
    </>
  );
}

function TopRow({ screen, nav, actions }: PartProps) {
  const { day, date, opening } = screen;
  return (
    <BoardTabs
      active={nav.tab}
      closed={day.closing.status === 'CLOSED'}
      {...useTabCounts(day)}
      onSelect={nav.setTab}
    >
      <OpenDrawerKey onOpen={openDrawerAction(opening)} />
      <NightCounters {...{ screen, nav }} />
      {showsUndoOnTop(nav, day, actions) && (
        <UndoLine step={actions.lastStep} onUndo={actions.undo} />
      )}
      {showsNight(nav, date) && (
        <NightKeys
          night={day.closing}
          today={screen.today}
          isToday={date === null}
          onPickDate={screen.onPickDate}
          onRefresh={screen.onChanged}
        />
      )}
      <ShellCorner target="estoque" />
    </BoardTabs>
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
  const onReopened = () => {
    // Quem reabre segue no Relatório: sem isso a tela pulava para o Quadro.
    nav.setTab('report');
    onChanged();
  };
  return (
    <SideTab
      tab={tab}
      {...{ shared, onClosed, onReopened, date, today, editExpenseId }}
    />
  );
}

/**
 * O Caixa no layout novo (2026-12-23): tirar pedido numa aba e acompanhar noutra, cada uma com a
 * tela inteira.
 */
export function BoardDayScreen(screen: BoardDayScreenProps) {
  useOwnShellBar();
  const nav = useBoardNav(screen);
  const actions = useBoardActions(screen.cash, screen.onChanged, useStepLock());
  const night = screen.day.closing.businessDate;
  const slots = useOrderSlots(night);
  return (
    <section
      className="cash-screen board-screen"
      data-fill={fillsScreen(nav) || undefined}
    >
      <TopRow {...{ screen, nav, actions }} />
      {screen.date !== null && (
        <OtherNightBar
          night={screen.day.closing}
          onBack={() => screen.onPickDate(null)}
        />
      )}
      {/* A tecla da data já diz a noite: o título fica só para o leitor de tela (topo A, 2026-12-29). */}
      <h1 className="sr-only">Caixa de {formatDateWithWeekday(night)}</h1>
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
