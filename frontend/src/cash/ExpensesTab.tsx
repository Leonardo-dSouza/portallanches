import { useState } from 'react';
import type { CashApi } from '../api/cash-api';
import type { Expense } from '../api/types';
import { ClosedNotice } from './ClosedNotice';
import { cashGridClassName } from './cash-grid';
import { ExpenseForm } from './ExpenseForm';
import { ExpenseList } from './ExpenseList';
import type { CashDay } from './use-cash-day';

interface TabProps {
  cash: CashApi;
  day: CashDay;
  isLive?: boolean;
  today?: string;
  onChanged(): void;
  /** Gasto que abre em edição (link do "Preço a conferir" em Compras). */
  initialEditId?: number | null;
}

export function ExpensesTab({
  cash,
  day,
  isLive = true,
  today,
  onChanged,
  initialEditId = null,
}: TabProps) {
  const [editing, setEditing] = useState<Expense | null>(
    () => day.expenses.find((e) => e.id === initialEditId) ?? null,
  );
  const locked = day.closing.status === 'CLOSED';
  const saved = () => {
    setEditing(null);
    onChanged();
  };
  return (
    <div className={cashGridClassName(locked)}>
      {locked ? (
        <ClosedNotice
          what="gastos"
          closing={day.closing}
          onReopened={onChanged}
        />
      ) : (
        <ExpenseForm
          key={editing?.id ?? 'novo'}
          cash={cash}
          day={day}
          editing={editing}
          isLive={isLive}
          today={today}
          onSaved={saved}
          onCancelEdit={() => setEditing(null)}
        />
      )}
      <ExpenseList
        cash={cash}
        day={day}
        locked={locked}
        onEdit={setEditing}
        onChanged={onChanged}
      />
    </div>
  );
}
