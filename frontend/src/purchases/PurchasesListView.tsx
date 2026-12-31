import { PriceReviewLink } from './PriceReviewLink';
import { Receipt } from 'lucide-react';
import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatMoney } from '../api/money';
import type {
  ExpensePurchaseRow,
  PurchaseInvoiceRow,
} from '../api/purchase-types';
import type { DateRange } from '../api/types';
import { EmptyState } from '../components/EmptyState';
import { SearchField } from '../components/SearchField';
import { formatDayLabel } from '../history/date-keys';
import { dayAnalyticsLink } from '../history/history-link';
import { useRangeData } from '../history/use-range-data';
import { EditableInvoiceDialog } from './EditableInvoiceDialog';
import { ExpensePurchaseDialog } from './ExpensePurchaseDialog';
import {
  documentNumberLabel,
  formatDocumentDate,
  formatIssuedAt,
  formatStockEnteredBadge,
  itemCountLabel,
} from './invoice-format';
import { outsideLabel } from './outside-items';
import { PeriodContent } from './PeriodContent';
import {
  PURCHASE_FILTERS,
  filterPurchaseRows,
  mergePurchaseListRows,
  purchaseFilterCounts,
  purchaseRowMatches,
  sumPurchaseRows,
  type PurchaseListRow,
  type PurchaseSourceFilter,
} from './purchase-list-rows';
import { usePurchaseApi } from './use-purchase-api';

function InvoiceStatusCell({ invoice }: { invoice: PurchaseInvoiceRow }) {
  return (
    <div className="purchases-status">
      {invoice.outsideItemCount > 0 && (
        <small className="purchases-outside">
          {outsideLabel(invoice.outsideItemCount)}
        </small>
      )}
      {invoice.aboveBaseCount > 0 && (
        <small className="purchases-above">
          {`${invoice.aboveBaseCount} acima da base`}
        </small>
      )}
      {invoice.stockEnteredAt && (
        <span className="tag tag-success text-xs">
          {formatStockEnteredBadge(
            invoice.stockEnteredAt,
            invoice.stockEnteredByName,
          )}
        </span>
      )}
      {invoice.outsideItemCount === 0 &&
        invoice.aboveBaseCount === 0 &&
        !invoice.stockEnteredAt && <span className="muted-cell">—</span>}
    </div>
  );
}

function ExpenseStatusCell({ expense }: { expense: ExpensePurchaseRow }) {
  return (
    <div className="purchases-status">
      <small className="purchases-outside">
        {`Sem nota · ${expense.stockItemCount} no estoque`}
      </small>
      {expense.priceReview && (
        <PriceReviewLink
          businessDate={expense.businessDate}
          expenseId={expense.expenseId}
        />
      )}
    </div>
  );
}

function NightCell({ businessDate }: { businessDate: string }) {
  return (
    <td>
      <Link className="purchases-night" to={dayAnalyticsLink(businessDate)}>
        {formatDayLabel(businessDate)}
      </Link>
    </td>
  );
}

function ViewKey({ label, onView }: { label: string; onView(): void }) {
  return (
    <td className="row-actions">
      <button
        type="button"
        className="button button-secondary button-sm"
        aria-label={label}
        onClick={onView}
      >
        <Receipt aria-hidden />
        Ver
      </button>
    </td>
  );
}

function InvoicePurchaseLine({
  inv,
  onView,
}: {
  inv: PurchaseInvoiceRow;
  onView(id: number): void;
}) {
  const differs = inv.expenseAmount !== inv.amountDue;
  const isReceipt = inv.number === null;
  return (
    <tr>
      <td className="purchases-date">{formatDocumentDate(inv)}</td>
      <td className="purchases-vendor">
        {inv.vendorName}
        <small className="block text-xs text-muted">
          {documentNumberLabel(inv.number)}
        </small>
      </td>
      <td className="num">{itemCountLabel(inv.itemCount)}</td>
      <td>
        <InvoiceStatusCell invoice={inv} />
      </td>
      <td className="num strong" data-differs={differs}>
        {formatMoney(inv.expenseAmount)}
        {differs && (
          <small className="purchases-note-amount">
            {`${isReceipt ? 'Cupom' : 'Nota'} ${formatMoney(inv.amountDue)}`}
          </small>
        )}
      </td>
      <NightCell businessDate={inv.businessDate} />
      <ViewKey
        label={
          isReceipt
            ? `Ver o cupom de ${inv.vendorName}`
            : `Ver a nota ${inv.number}`
        }
        onView={() => onView(inv.id)}
      />
    </tr>
  );
}

function ExpensePurchaseLine({
  exp,
  onView,
}: {
  exp: ExpensePurchaseRow;
  onView(expense: ExpensePurchaseRow): void;
}) {
  return (
    <tr>
      <td className="purchases-date">{formatIssuedAt(exp.createdAt)}</td>
      <td className="purchases-vendor">{exp.vendorLabel}</td>
      <td className="num">{itemCountLabel(exp.itemCount)}</td>
      <td>
        <ExpenseStatusCell expense={exp} />
      </td>
      <td className="num strong">{formatMoney(exp.amount)}</td>
      <NightCell businessDate={exp.businessDate} />
      <ViewKey
        label={`Ver compra ${exp.vendorLabel} de ${formatDayLabel(exp.businessDate)}`}
        onView={() => onView(exp)}
      />
    </tr>
  );
}

interface PurchaseViewers {
  onViewInvoice(id: number): void;
  onViewExpense(expense: ExpensePurchaseRow): void;
}

function PurchaseRow({
  row,
  onViewInvoice,
  onViewExpense,
}: PurchaseViewers & { row: PurchaseListRow }) {
  if (row.kind === 'invoice')
    return <InvoicePurchaseLine inv={row.invoice} onView={onViewInvoice} />;
  return <ExpensePurchaseLine exp={row.expense} onView={onViewExpense} />;
}

function FilterChips({
  active,
  counts,
  onChange,
}: {
  active: PurchaseSourceFilter;
  counts: Record<PurchaseSourceFilter, number>;
  onChange(next: PurchaseSourceFilter): void;
}) {
  return (
    <div
      className="purchases-filters"
      role="group"
      aria-label="Filtrar compras"
    >
      {PURCHASE_FILTERS.map((filter) => (
        <button
          key={filter.id}
          type="button"
          className="toggle-key toggle-key-sm"
          aria-pressed={filter.id === active}
          onClick={() => onChange(filter.id)}
        >
          {filter.label}
          <span className="toggle-key-count">{counts[filter.id]}</span>
        </button>
      ))}
    </div>
  );
}

function PurchasesGrid({
  shown,
  onViewInvoice,
  onViewExpense,
}: PurchaseViewers & { shown: PurchaseListRow[] }) {
  return (
    <div className="card card-flush">
      <div className="table-scroll">
        <table className="table table-cards purchases-table">
          <thead>
            <tr>
              <th>Data</th>
              <th>Mercado / conta</th>
              <th className="num">Itens</th>
              <th>Situação</th>
              <th className="num">Valor</th>
              <th>Noite</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => (
              <PurchaseRow
                key={row.key}
                row={row}
                onViewInvoice={onViewInvoice}
                onViewExpense={onViewExpense}
              />
            ))}
          </tbody>
          <tfoot>
            <tr className="totals">
              <th colSpan={4}>{`Total (${shown.length})`}</th>
              <td className="num strong">{sumPurchaseRows(shown)}</td>
              <td colSpan={2} />
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

/** A busca e o filtro (Todas, Notas, Sem nota); a contagem de cada filtro segue a busca. */
function usePurchaseRows(
  invoices: PurchaseInvoiceRow[],
  expenses: ExpensePurchaseRow[],
) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<PurchaseSourceFilter>('all');
  const searched = mergePurchaseListRows(invoices, expenses).filter((row) =>
    purchaseRowMatches(query, row),
  );
  const counts = purchaseFilterCounts(searched);
  const shown = filterPurchaseRows(searched, filter);
  return { query, setQuery, filter, setFilter, counts, shown };
}

function PurchasesTable({
  invoices,
  expenses,
  onChanged,
}: {
  invoices: PurchaseInvoiceRow[];
  expenses: ExpensePurchaseRow[];
  onChanged(): void;
}) {
  const list = usePurchaseRows(invoices, expenses);
  const [viewingInvoiceId, setViewingInvoiceId] = useState<number | null>(null);
  const [viewingExpense, setViewingExpense] =
    useState<ExpensePurchaseRow | null>(null);
  return (
    <>
      <div className="purchases-toolbar">
        <SearchField
          label="Buscar compra"
          placeholder="Mercado, conta, nº ou data (ex.: 30/10)"
          value={list.query}
          onChange={list.setQuery}
        />
        <FilterChips
          active={list.filter}
          counts={list.counts}
          onChange={list.setFilter}
        />
      </div>
      <PurchasesGrid
        shown={list.shown}
        onViewInvoice={setViewingInvoiceId}
        onViewExpense={setViewingExpense}
      />
      {viewingInvoiceId !== null && (
        <EditableInvoiceDialog
          invoiceId={viewingInvoiceId}
          purchaseInvoice={invoices.find((r) => r.id === viewingInvoiceId)}
          onSaved={onChanged}
          onClose={() => setViewingInvoiceId(null)}
        />
      )}
      {viewingExpense && (
        <ExpensePurchaseDialog
          expense={viewingExpense}
          onClose={() => setViewingExpense(null)}
        />
      )}
    </>
  );
}

/**
 * Compras → Compras: notas fiscais e gastos sem nota com itens do período, da noite mais
 * recente para a mais antiga.
 *
 * @example <PurchasesListView range={{ from: '2026-09-01', to: '2026-09-30' }} />
 */
export function PurchasesListView({ range }: { range: DateRange | null }) {
  const purchases = usePurchaseApi();
  const load = useCallback(
    (r: DateRange) =>
      Promise.all([purchases.invoices(r), purchases.expensePurchases(r)]),
    [purchases],
  );
  const state = useRangeData(load, range);
  return (
    <PeriodContent state={state} loadingLabel="Carregando as compras…">
      {([invoices, expenses]) =>
        invoices.length === 0 && expenses.length === 0 ? (
          <EmptyState
            title="Nenhuma compra nos últimos 12 meses"
            hint="As notas e gastos com itens entram pelo Caixa, em Gastos."
          />
        ) : (
          <PurchasesTable
            invoices={invoices}
            expenses={expenses}
            onChanged={state.reload}
          />
        )
      }
    </PeriodContent>
  );
}
