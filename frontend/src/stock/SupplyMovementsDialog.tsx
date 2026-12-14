import { useContext, useState } from 'react';
import { Link, useInRouterContext } from 'react-router-dom';
import { formatQuantity } from '../api/quantity';
import type { StockApi } from '../api/stock-api';
import type {
  DateRange,
  MovementLink,
  StockItem,
  StockMovementTotals,
  SupplyMovementItem,
  SupplyMovementKind,
} from '../api/types';
import { AuthContext } from '../auth/auth-context';
import { DateRangeField } from '../calendar/DateRangeField';
import { Dialog } from '../components/Dialog';
import { SelectField } from '../components/SelectField';
import { Skeleton } from '../components/Skeleton';
import { dayAnalyticsLink } from '../history/history-link';
import { MovementOrderDialog } from './MovementOrderDialog';
import {
  formatAdjustedQuantity,
  formatMovementCellQuantity,
  formatMovementDateTime,
} from './movement-format';
import {
  useSupplyMovements,
  type SupplyMovementsState,
} from './use-supply-movements';

const KIND_OPTIONS: { value: SupplyMovementKind; label: string }[] = [
  { value: 'ENTRY', label: 'Entrada' },
  { value: 'COUNT', label: 'Contagem' },
  { value: 'CHECK', label: 'Conferência' },
  { value: 'REVERSAL', label: 'Estorno' },
  { value: 'SALE', label: 'Venda' },
  { value: 'SALE_RETURN', label: 'Devolução' },
];

/** Venda com link: abre o pedido por cima das movimentações. */
type OrderLink = Extract<MovementLink, { kind: 'order' }>;

interface FiltersProps {
  range: DateRange;
  today: string;
  kind: SupplyMovementKind | '';
  onRangeChange(range: DateRange): void;
  onKindChange(kind: SupplyMovementKind | ''): void;
}

function MovementsFiltersBar({
  range,
  today,
  kind,
  onRangeChange,
  onKindChange,
}: FiltersProps) {
  return (
    <div className="movements-filters">
      <DateRangeField
        label="Período"
        value={range}
        today={today}
        onChange={onRangeChange}
      />
      <SelectField
        label="Tipo"
        value={kind}
        options={KIND_OPTIONS}
        emptyLabel="Todos os tipos"
        onChange={(value) => onKindChange(value as SupplyMovementKind | '')}
      />
    </div>
  );
}

function MovementsSummaryBar({
  totals,
  unit,
}: {
  totals: StockMovementTotals;
  unit: string;
}) {
  return (
    <div className="movements-summary">
      <div className="movement-stat">
        <span className="movement-stat-label">Entrou</span>
        <span className="movement-stat-value">
          +{formatQuantity(totals.entered)} {unit}
        </span>
      </div>
      <div className="movement-stat">
        <span className="movement-stat-label">Vendeu</span>
        <span className="movement-stat-value">
          {formatQuantity(totals.sold)} {unit}
        </span>
      </div>
      <div className="movement-stat">
        <span className="movement-stat-label">Ajustou</span>
        <span className="movement-stat-value">
          {formatAdjustedQuantity(totals.adjusted)} {unit}
        </span>
      </div>
    </div>
  );
}

function DayAnalyticsLink({ businessDate }: { businessDate: string }) {
  const inRouter = useInRouterContext();
  const to = dayAnalyticsLink(businessDate);
  if (!inRouter) {
    return (
      <a className="movement-link" href={to}>
        Ir para o dia
      </a>
    );
  }
  return (
    <Link className="movement-link" to={to}>
      Ir para o dia
    </Link>
  );
}

function MovementOriginCell({
  item,
  isAdmin,
  onOpenOrder,
}: {
  item: SupplyMovementItem;
  isAdmin: boolean;
  onOpenOrder(link: OrderLink): void;
}) {
  const link = isAdmin ? item.link : null;
  if (!link) return <>{item.origin ?? '—'}</>;
  return (
    <span className="movement-origin">
      <span>
        {link.kind === 'order' ? (
          <button
            type="button"
            className="movement-link"
            onClick={() => onOpenOrder(link)}
          >
            {item.origin ?? `Pedido #${link.orderId}`}
          </button>
        ) : (
          (item.origin ?? 'Gasto')
        )}
      </span>
      <span className="movement-origin-links">
        <DayAnalyticsLink businessDate={link.businessDate} />
      </span>
    </span>
  );
}

function MovementRow({
  item,
  unit,
  isAdmin,
  onOpenOrder,
}: {
  item: SupplyMovementItem;
  unit: string;
  isAdmin: boolean;
  onOpenOrder(link: OrderLink): void;
}) {
  return (
    <tr>
      <td data-label="Data/Hora" className="muted-cell">
        {formatMovementDateTime(item.createdAt)}
      </td>
      <td data-label="Tipo">
        <span className="tag">{item.kindLabel}</span>
      </td>
      <td data-label="Origem">
        <MovementOriginCell
          item={item}
          isAdmin={isAdmin}
          onOpenOrder={onOpenOrder}
        />
      </td>
      <td data-label="Quantidade" className="num strong">
        {formatMovementCellQuantity(item, unit)}
      </td>
      <td data-label="Saldo depois" className="num">
        {formatQuantity(item.balanceAfter)} {unit}
      </td>
      <td data-label="Quem" className="muted-cell">
        {item.createdByName}
      </td>
    </tr>
  );
}

function MovementsTable({
  movements,
  unit,
  isAdmin,
  onOpenOrder,
}: {
  movements: SupplyMovementItem[];
  unit: string;
  isAdmin: boolean;
  onOpenOrder(link: OrderLink): void;
}) {
  if (movements.length === 0) {
    return <p className="hint">Nenhuma movimentação no período selecionado.</p>;
  }
  return (
    <div className="card card-flush">
      <div className="table-scroll">
        <table className="table table-stack">
          <thead>
            <tr>
              <th>Data/Hora</th>
              <th>Tipo</th>
              <th>Origem</th>
              <th className="num">Quantidade</th>
              <th className="num">Saldo depois</th>
              <th>Quem</th>
            </tr>
          </thead>
          <tbody>
            {movements.map((m) => (
              <MovementRow
                key={m.id}
                item={m}
                unit={unit}
                isAdmin={isAdmin}
                onOpenOrder={onOpenOrder}
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

interface MovementsBodyProps {
  state: SupplyMovementsState;
  today: string;
  unit: string;
  isAdmin: boolean;
  onOpenOrder(link: OrderLink): void;
}

/** Filtros, aviso de erro, totais e a tabela; o esqueleto só antes da 1ª resposta. */
function MovementsBody({
  state,
  today,
  unit,
  isAdmin,
  onOpenOrder,
}: MovementsBodyProps) {
  return (
    <>
      <MovementsFiltersBar
        range={state.range}
        today={today}
        kind={state.kind}
        onRangeChange={state.setRange}
        onKindChange={state.setKind}
      />
      {state.error && (
        <p className="form-error" role="alert">
          {state.error}
        </p>
      )}
      {state.report && (
        <MovementsSummaryBar totals={state.report.totals} unit={unit} />
      )}
      {state.loading && !state.report && (
        <Skeleton label="Carregando movimentações…" rows={4} />
      )}
      {state.report && (
        <MovementsTable
          movements={state.report.movements}
          unit={unit}
          isAdmin={isAdmin}
          onOpenOrder={onOpenOrder}
        />
      )}
    </>
  );
}

interface SupplyMovementsDialogProps {
  supply: StockItem;
  stock: StockApi;
  today: string;
  onClose(): void;
}

/**
 * Diálogo com o histórico de movimentações do insumo, filtros por período e tipo,
 * totalizadores e links de rastreio (só admin).
 *
 * @example <SupplyMovementsDialog supply={item} stock={stock} today="2026-11-05" onClose={close} />
 */
export function SupplyMovementsDialog({
  supply,
  stock,
  today,
  onClose,
}: SupplyMovementsDialogProps) {
  const state = useSupplyMovements(stock, supply.supplyId, today);
  const auth = useContext(AuthContext);
  const isAdmin = auth?.user?.role === 'ADMIN';
  const [openOrder, setOpenOrder] = useState<OrderLink | null>(null);
  const unit = state.report?.supply.countUnit ?? supply.countUnit;

  return (
    <>
      <Dialog
        title={`Movimentações: ${supply.name}`}
        onClose={onClose}
        wide
        className="movements-dialog"
      >
        <MovementsBody
          state={state}
          today={today}
          unit={unit}
          isAdmin={isAdmin}
          onOpenOrder={setOpenOrder}
        />
      </Dialog>
      {openOrder && (
        <MovementOrderDialog
          orderId={openOrder.orderId}
          businessDate={openOrder.businessDate}
          onClose={() => setOpenOrder(null)}
        />
      )}
    </>
  );
}
