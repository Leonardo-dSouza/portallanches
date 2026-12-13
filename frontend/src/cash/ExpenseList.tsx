import { Ban, History, Pencil, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import type { CashApi } from '../api/cash-api';
import { errorMessage } from '../api/error-message';
import { formatMoney } from '../api/money';
import type { Expense } from '../api/types';
import { useAuth } from '../auth/auth-context';
import { EmptyState } from '../components/EmptyState';
import { InvoiceItemsButton } from '../purchases/InvoiceItemsButton';
import { CancelExpenseDialog } from './CancelExpenseDialog';
import { ExpenseHistoryDialog } from './ExpenseHistoryDialog';
import type { CashDay } from './use-cash-day';
import { FormError } from '../components/FormError';

interface ExpenseListProps {
  cash: CashApi;
  day: CashDay;
  locked: boolean;
  onEdit(expense: Expense): void;
  onChanged(): void;
}

interface ExpenseRowActionsProps {
  expense: Expense;
  isCanceled: boolean;
  isAdmin: boolean;
  locked: boolean;
  onEdit(expense: Expense): void;
  onCancel(expense: Expense): void;
  onRestore(expense: Expense): void;
  onHistory(expense: Expense): void;
}

function HistoryButton({ onClick }: { onClick(): void }) {
  return (
    <button type="button" className="button-ghost button-sm" onClick={onClick}>
      <History aria-hidden />
      Histórico
    </button>
  );
}

/** Gasto cancelado: só o admin restaura ou vê o histórico. */
function CanceledExpenseActions(props: ExpenseRowActionsProps) {
  const { expense, isAdmin } = props;
  return (
    <td className="row-actions">
      {isAdmin && (
        <>
          <button
            type="button"
            className="button button-secondary button-sm"
            onClick={() => props.onRestore(expense)}
          >
            <RotateCcw aria-hidden />
            Restaurar
          </button>
          <HistoryButton onClick={() => props.onHistory(expense)} />
        </>
      )}
    </td>
  );
}

function ExpenseRowActions(props: ExpenseRowActionsProps) {
  const { expense, isAdmin, locked } = props;
  if (props.isCanceled) return <CanceledExpenseActions {...props} />;
  return (
    <td className="row-actions">
      {!locked && (
        <>
          <button
            type="button"
            className="button button-secondary button-sm"
            onClick={() => props.onEdit(expense)}
          >
            <Pencil aria-hidden />
            Editar
          </button>
          <button
            type="button"
            className="button-ghost button-sm button-danger"
            onClick={() => props.onCancel(expense)}
          >
            <Ban aria-hidden />
            Cancelar
          </button>
        </>
      )}
      {isAdmin && <HistoryButton onClick={() => props.onHistory(expense)} />}
    </td>
  );
}

type ExpenseRowProps = Omit<ExpenseRowActionsProps, 'isCanceled'> & {
  day: CashDay;
};

function ExpenseRow(props: ExpenseRowProps) {
  const { expense, day, isAdmin } = props;
  const isCanceled = Boolean(expense.canceledAt);
  return (
    <tr className="expense-row" data-canceled={isCanceled || undefined}>
      <td data-label="Fornecedor ou conta">
        <span className="expense-type-cell">
          {day.expenseTypes.find((t) => t.id === expense.expenseTypeId)?.name ??
            '—'}
          {isCanceled && (
            <span className="tag" data-kind="CANCELED">
              Cancelado
            </span>
          )}
          {isAdmin && expense.priceReview && !isCanceled && (
            <span className="tag" data-tone="warning">
              Preço a conferir
            </span>
          )}
          {expense.invoice && <InvoiceItemsButton invoice={expense.invoice} />}
        </span>
      </td>
      <td className="num strong" data-label="Valor">
        {formatMoney(expense.amount)}
      </td>
      <td data-label="Observação">{expense.description ?? '—'}</td>
      <ExpenseRowActions {...props} isCanceled={isCanceled} />
    </tr>
  );
}

function ExpenseTableHead() {
  return (
    <thead>
      <tr>
        <th>Fornecedor ou conta</th>
        <th className="num">Valor</th>
        <th>Observação</th>
        <th />
      </tr>
    </thead>
  );
}

type ExpenseTableProps = Omit<ExpenseRowProps, 'expense'>;

function ExpenseTable(props: ExpenseTableProps) {
  return (
    <div className="table-scroll">
      <table className="table table-stack">
        <ExpenseTableHead />
        <tbody>
          {props.day.expenses.map((expense) => (
            <ExpenseRow key={expense.id} {...props} expense={expense} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface ExpenseDialogsProps {
  cash: CashApi;
  day: CashDay;
  canceling: Expense | null;
  historyTarget: Expense | null;
  onCanceled(): void;
  onCloseCancel(): void;
  onCloseHistory(): void;
}

function ExpenseDialogs({
  cash,
  day,
  canceling,
  historyTarget,
  ...on
}: ExpenseDialogsProps) {
  return (
    <>
      {canceling && (
        <CancelExpenseDialog
          cash={cash}
          expense={canceling}
          onCanceled={on.onCanceled}
          onClose={on.onCloseCancel}
        />
      )}
      {historyTarget && (
        <ExpenseHistoryDialog
          cash={cash}
          expense={historyTarget}
          types={day.expenseTypes}
          onClose={on.onCloseHistory}
        />
      )}
    </>
  );
}

/** Restaurar um gasto cancelado (só admin); a recusa aparece em cima da lista. */
function useRestoreExpense(cash: CashApi, onChanged: () => void) {
  const [error, setError] = useState<string | null>(null);
  const restore = async (expense: Expense) => {
    try {
      await cash.restoreExpense(expense.id);
      setError(null);
      onChanged();
    } catch (failure) {
      setError(errorMessage(failure));
    }
  };
  return { error, restore };
}

/**
 * Lista de gastos do dia no caixa: permite editar, cancelar (com confirmação),
 * restaurar (só admin) e abrir o histórico de eventos (só admin).
 */
export function ExpenseList({
  cash,
  day,
  locked,
  onEdit,
  onChanged,
}: ExpenseListProps) {
  const [canceling, setCanceling] = useState<Expense | null>(null);
  const [historyTarget, setHistoryTarget] = useState<Expense | null>(null);
  const isAdmin = useAuth().user?.role === 'ADMIN';
  const { error, restore } = useRestoreExpense(cash, onChanged);
  if (day.expenses.length === 0)
    return (
      <EmptyState
        title="Nenhum gasto neste dia"
        hint="Use o formulário ao lado para lançar o primeiro."
      />
    );
  return (
    <div className="card card-flush">
      <FormError message={error} />
      <ExpenseTable
        day={day}
        isAdmin={isAdmin}
        locked={locked}
        onEdit={onEdit}
        onCancel={setCanceling}
        onRestore={(e) => void restore(e)}
        onHistory={setHistoryTarget}
      />
      <ExpenseDialogs
        cash={cash}
        day={day}
        canceling={canceling}
        historyTarget={historyTarget}
        onCanceled={onChanged}
        onCloseCancel={() => setCanceling(null)}
        onCloseHistory={() => setHistoryTarget(null)}
      />
    </div>
  );
}
