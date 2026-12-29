import type { ReactNode } from 'react';
import { TabBar } from '../../components/TabBar';
import type { TabId } from '../CashTabs';
import type { LastStep } from './use-board-actions';

/** As abas do layout novo: Pedidos vira três (Quadro e Lista separados em 2026-12-28). */
export type BoardTabId = 'new' | 'board' | 'list' | Exclude<TabId, 'orders'>;

const LABELS: Record<BoardTabId, string> = {
  new: 'Novo pedido',
  board: 'Quadro',
  list: 'Lista',
  expenses: 'Gastos',
  staff: 'Consumo',
  fiado: 'Fiado',
  report: 'Relatório',
};

interface BoardTabsProps {
  active: BoardTabId;
  /** A noite fechada não tem Quadro: nada mais anda, só a Lista. */
  closed: boolean;
  counts: Partial<Record<BoardTabId, number>>;
  onSelect(tab: BoardTabId): void;
  /** As teclas do canto direito, que mudam com a aba. */
  children?: ReactNode;
}

/** @example <BoardTabs active="board" closed={false} counts={{ board: 9 }} onSelect={setTab} /> */
export function BoardTabs(props: BoardTabsProps) {
  const { active, closed, counts, onSelect, children } = props;
  const ids = (Object.keys(LABELS) as BoardTabId[]).filter(
    (id) => !(closed && id === 'board'),
  );
  const tabs = ids.map((id) => ({
    id,
    label: LABELS[id],
    count: counts[id],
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
