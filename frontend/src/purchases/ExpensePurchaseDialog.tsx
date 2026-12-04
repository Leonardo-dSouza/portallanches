import { PriceReviewLink } from './PriceReviewLink';
import { Link } from 'react-router-dom';
import { formatMoney } from '../api/money';
import type {
  ExpensePurchaseItemRow,
  ExpensePurchaseRow,
} from '../api/purchase-types';
import { formatQuantity } from '../api/quantity';
import { Dialog } from '../components/Dialog';
import { formatDate, formatDayLabel } from '../history/date-keys';
import { dayAnalyticsLink } from '../history/history-link';
import { formatIssuedAt, itemCountLabel } from './invoice-format';

interface ExpensePurchaseDialogProps {
  expense: ExpensePurchaseRow;
  onClose(): void;
}

function itemQuantityLabel(item: ExpensePurchaseItemRow): string {
  const base = `${formatQuantity(item.quantity)} ${item.unit}`;
  return item.packageName ? `${base} (${item.packageName})` : base;
}

function ExpenseItemRow({ item }: { item: ExpensePurchaseItemRow }) {
  return (
    <tr>
      <td>{item.supplyName}</td>
      <td className="num">{itemQuantityLabel(item)}</td>
      <td className="num">
        {item.amount !== null ? formatMoney(item.amount) : 'Sem preço'}
      </td>
      <td>{item.expiresOn ? formatDate(item.expiresOn) : '—'}</td>
      <td>
        {item.enterStock ? (
          <span className="tag tag-success text-xs">No estoque</span>
        ) : (
          '—'
        )}
      </td>
    </tr>
  );
}

/**
 * Detalhe de um gasto sem nota em Compras: itens comprados (quantidade com embalagem, valor,
 * validade e se entrou no estoque) e link para o dia do caixa.
 *
 * @example <ExpensePurchaseDialog expense={expense} onClose={close} />
 */
export function ExpensePurchaseDialog({
  expense,
  onClose,
}: ExpensePurchaseDialogProps) {
  return (
    <Dialog title={expense.vendorLabel} onClose={onClose} wide>
      <div className="expense-purchase-summary">
        <span>{formatDayLabel(expense.businessDate)}</span>
        <span className="muted-cell">{formatIssuedAt(expense.createdAt)}</span>
        <span>{itemCountLabel(expense.itemCount)}</span>
        <strong>{formatMoney(expense.amount)}</strong>
        {expense.priceReview && (
          <PriceReviewLink
            businessDate={expense.businessDate}
            expenseId={expense.expenseId}
          />
        )}
        <Link
          className="purchases-night"
          to={dayAnalyticsLink(expense.businessDate)}
        >
          Ir para o dia
        </Link>
      </div>
      <div className="table-scroll">
        <table className="table purchases-table">
          <thead>
            <tr>
              <th>Insumo</th>
              <th className="num">Quantidade</th>
              <th className="num">Valor</th>
              <th>Validade</th>
              <th>Estoque</th>
            </tr>
          </thead>
          <tbody>
            {expense.items.map((item) => (
              <ExpenseItemRow key={item.position} item={item} />
            ))}
          </tbody>
        </table>
      </div>
      <div className="dialog-actions">
        <button type="button" className="button" onClick={onClose}>
          Fechar
        </button>
      </div>
    </Dialog>
  );
}
