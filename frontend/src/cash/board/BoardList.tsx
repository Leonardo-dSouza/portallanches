import { EmptyState } from '../../components/EmptyState';
import { newestFirst, showsFiadoDue } from '../order-filters';
import { OrderTable, type OrderTableProps } from '../OrderList';
import type { CashDay } from '../use-cash-day';
import { BoardListFilters } from './BoardListFilters';
import {
  matchesBoardList,
  matchesDueText,
  type BoardListCriteria,
} from './list-criteria';

interface BoardListProps extends Omit<OrderTableProps, 'orders' | 'due'> {
  criteria: BoardListCriteria;
  onCriteriaChange(criteria: BoardListCriteria): void;
}

/** Os fiados de outras noites: em Todos e A pagar, sem seletor escolhido, e pelo nome na busca. */
function dueShown(day: CashDay, { base, stage, text }: BoardListCriteria) {
  if (stage !== null || !showsFiadoDue(base)) return [];
  return day.fiadoDue.filter((due) => matchesDueText(due, text));
}

/**
 * Todos os pedidos da noite na largura inteira, com busca: é aqui que se acha o que já saiu do
 * quadro. Sem paginação.
 *
 * @example <BoardList criteria={criteria} onCriteriaChange={setCriteria} day={day} … />
 */
export function BoardList(props: BoardListProps) {
  const { criteria, onCriteriaChange, ...table } = props;
  const { day } = table;
  if (day.orders.length === 0 && day.fiadoDue.length === 0)
    return (
      <EmptyState
        title="Nenhum pedido neste dia"
        hint="Use a aba Novo pedido para lançar o primeiro."
      />
    );
  const orders = newestFirst(day.orders).filter((order) =>
    matchesBoardList(order, criteria),
  );
  const due = dueShown(day, criteria);
  const notFound =
    criteria.text.trim() !== '' && orders.length + due.length === 0;
  return (
    <div className="card card-flush board-list">
      <BoardListFilters
        day={day}
        criteria={criteria}
        onChange={onCriteriaChange}
      />
      {notFound ? (
        <p className="page-message">Nenhum pedido com esse nome ou número.</p>
      ) : (
        <OrderTable {...table} orders={orders} due={due} />
      )}
    </div>
  );
}
