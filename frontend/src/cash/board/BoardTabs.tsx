import type { ReactNode } from 'react';
import {
  ClipboardTextIcon,
  KanbanIcon,
  ListBulletsIcon,
  NotePencilIcon,
} from '../../components/phosphor-icons';
import { TabBar, type TabItem } from '../../components/TabBar';
import type { TabId } from '../CashTabs';
import type { LastStep } from './use-board-actions';

/** As abas do layout novo: Pedidos vira três (Quadro e Lista separados em 2026-12-28). */
export type BoardTabId = 'new' | 'board' | 'list' | Exclude<TabId, 'orders'>;

/** O Quadro vem primeiro (2026-12-29); só as três abas de pedido, as da noite toda, têm ícone. */
const OPEN_TABS: readonly TabItem<BoardTabId>[] = [
  { id: 'board', label: 'Quadro', icon: KanbanIcon },
  { id: 'new', label: 'Novo pedido', icon: NotePencilIcon },
  { id: 'list', label: 'Lista', icon: ListBulletsIcon },
  { id: 'expenses', label: 'Gastos' },
  { id: 'staff', label: 'Consumo' },
  { id: 'fiado', label: 'Fiado' },
  { id: 'report', label: 'Relatório' },
];

/**
 * Noite fechada é para olhar (2026-12-29, pedido do dono): o Relatório vem primeiro, com o ícone de
 * aba principal. Saem o Quadro, o Novo pedido e o Fiado, em que nada mais anda.
 */
const CLOSED_TABS: readonly TabItem<BoardTabId>[] = [
  { id: 'report', label: 'Relatório', icon: ClipboardTextIcon },
  { id: 'list', label: 'Lista', icon: ListBulletsIcon },
  { id: 'expenses', label: 'Gastos' },
  { id: 'staff', label: 'Consumo' },
];

const tabsOf = (closed: boolean) => (closed ? CLOSED_TABS : OPEN_TABS);

/**
 * A aba que aparece: a escolhida ou, se a noite fechada não a tem, o Relatório.
 *
 * @example shownTab('board', true) // 'report'
 */
export function shownTab(chosen: BoardTabId, closed: boolean): BoardTabId {
  return tabsOf(closed).some(({ id }) => id === chosen) ? chosen : 'report';
}

interface BoardTabsProps {
  active: BoardTabId;
  /** A noite fechada tem outras abas, com o Relatório na frente. */
  closed: boolean;
  counts: Partial<Record<BoardTabId, number>>;
  /** Há pedido atrasado: o número do Quadro fica vermelho. */
  late?: boolean;
  onSelect(tab: BoardTabId): void;
  /** As teclas do canto direito, que mudam com a aba. */
  children?: ReactNode;
}

/** @example <BoardTabs active="board" closed={false} counts={{ board: 9 }} onSelect={setTab} /> */
export function BoardTabs(props: BoardTabsProps) {
  const { active, closed, counts, late, onSelect, children } = props;
  const tabs = tabsOf(closed).map((tab) => ({
    ...tab,
    count: counts[tab.id],
    late: tab.id === 'board' && late,
  }));
  return (
    <div className="board-tabs">
      <TabBar tabs={tabs} active={active} onSelect={onSelect} />
      <div className="board-tabs-side">{children}</div>
    </div>
  );
}

/**
 * "#6 despachado · Desfazer": o último passo dado, até a próxima ação.
 *
 * @example <UndoLine step={actions.lastStep} onUndo={actions.undo} />
 */
export function UndoLine({
  step,
  onUndo,
}: {
  step: LastStep | null;
  onUndo(): void;
}) {
  return (
    <span className="board-undo" role="status">
      {step && (
        <>
          <span>{`#${step.dayNumber} ${step.text}`}</span>
          <button type="button" className="board-link" onClick={onUndo}>
            Desfazer
          </button>
        </>
      )}
    </span>
  );
}
