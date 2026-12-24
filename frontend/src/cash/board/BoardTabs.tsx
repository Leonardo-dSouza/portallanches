import { Columns3, List } from 'lucide-react';
import type { ReactNode } from 'react';
import { TabBar } from '../../components/TabBar';
import type { TabId } from '../CashTabs';
import type { OrdersView } from './BoardOrders';
import type { LastStep } from './use-board-actions';

/** As abas do layout novo: Pedidos vira duas. */
export type BoardTabId = 'new' | 'board' | Exclude<TabId, 'orders'>;

const LABELS: Record<BoardTabId, string> = {
  new: 'Novo pedido',
  board: 'Quadro',
  expenses: 'Gastos',
  staff: 'Consumo',
  fiado: 'Fiado',
  report: 'Relatório',
};

interface BoardTabsProps {
  active: BoardTabId;
  counts: Partial<Record<BoardTabId, number>>;
  onSelect(tab: BoardTabId): void;
  /** As teclas do canto direito, que mudam com a aba. */
  children?: ReactNode;
}

/** @example <BoardTabs active="board" counts={{ board: 9 }} onSelect={setTab} /> */
export function BoardTabs(props: BoardTabsProps) {
  const { active, counts, onSelect, children } = props;
  const tabs = (Object.keys(LABELS) as BoardTabId[]).map((id) => ({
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

/**
 * A tecla que troca o Quadro pela Lista, sempre no mesmo lugar.
 *
 * @example <ViewKey view="board" onChange={setView} />
 */
export function ViewKey({
  view,
  onChange,
}: {
  view: OrdersView;
  onChange(view: OrdersView): void;
}) {
  const isBoard = view === 'board';
  const Icon = isBoard ? List : Columns3;
  return (
    <button
      type="button"
      className="button button-secondary button-sm"
      title={isBoard ? 'Ver todos os pedidos da noite' : 'Voltar ao quadro'}
      onClick={() => onChange(isBoard ? 'list' : 'board')}
    >
      <Icon aria-hidden />
      {isBoard ? 'Lista' : 'Quadro'}
    </button>
  );
}
