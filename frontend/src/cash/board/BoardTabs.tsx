import type { ReactNode } from 'react';
import {
  KanbanIcon,
  ListBulletsIcon,
  NotePencilIcon,
  type AppIcon,
} from '../../components/phosphor-icons';
import { TabBar } from '../../components/TabBar';
import type { TabId } from '../CashTabs';
import type { LastStep } from './use-board-actions';

/** As abas do layout novo: Pedidos vira três (Quadro e Lista separados em 2026-12-28). */
export type BoardTabId = 'new' | 'board' | 'list' | Exclude<TabId, 'orders'>;

/** O Quadro vem primeiro (2026-12-29); só as três abas de pedido, as da noite toda, têm ícone. */
const TABS: { id: BoardTabId; label: string; icon?: AppIcon }[] = [
  { id: 'board', label: 'Quadro', icon: KanbanIcon },
  { id: 'new', label: 'Novo pedido', icon: NotePencilIcon },
  { id: 'list', label: 'Lista', icon: ListBulletsIcon },
  { id: 'expenses', label: 'Gastos' },
  { id: 'staff', label: 'Consumo' },
  { id: 'fiado', label: 'Fiado' },
  { id: 'report', label: 'Relatório' },
];

interface BoardTabsProps {
  active: BoardTabId;
  /** A noite fechada não tem Quadro: nada mais anda, só a Lista. */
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
  const shown = TABS.filter(({ id }) => !(closed && id === 'board'));
  const tabs = shown.map((tab) => ({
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
