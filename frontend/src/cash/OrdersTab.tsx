import { useRef } from 'react';
import type { CashApi } from '../api/cash-api';
import { ClosedNotice } from './ClosedNotice';
import { cashGridClassName } from './cash-grid';
import { OrderForm } from './OrderForm';
import type { OrderCriteria } from './order-filters';
import { OrderList } from './OrderList';
import type { CashDay } from './use-cash-day';
import { useOrdersTabForm } from './use-orders-tab-form';

interface TabProps {
  cash: CashApi;
  day: CashDay;
  onChanged(): void;
  onReloadDay?: () => Promise<CashDay | null>;
  filter: OrderCriteria;
  onFilterChange(filter: OrderCriteria): void;
}

/** A comanda acha o item novo no cardápio recarregado junto com o dia. */
function menuReloader(onReloadDay: TabProps['onReloadDay']) {
  if (!onReloadDay) return undefined;
  return async () => (await onReloadDay())?.menu ?? null;
}

export function OrdersTab({
  cash,
  day,
  onChanged,
  onReloadDay,
  filter,
  onFilterChange,
}: TabProps) {
  const form = useOrdersTabForm(onChanged);
  const locked = day.closing.status === 'CLOSED';
  // No celular (2026-11-05): após salvar, a comanda rola até a lista de pedidos.
  const orderListRef = useRef<HTMLElement>(null);
  return (
    <div className={cashGridClassName(locked)}>
      {locked ? (
        <ClosedNotice
          what="pedidos"
          closing={day.closing}
          onReopened={onChanged}
        />
      ) : (
        <OrderForm
          key={form.formKey}
          cash={cash}
          day={day}
          editing={form.editing}
          adding={form.adding}
          onSaved={form.saved}
          onReloadMenu={menuReloader(onReloadDay)}
          onCancelEdit={form.cancel}
          orderListRef={orderListRef}
        />
      )}
      <OrderList
        cash={cash}
        day={day}
        locked={locked}
        editingId={form.editingId}
        onAdd={form.startAdd}
        onEdit={form.startEdit}
        onChanged={onChanged}
        sectionRef={orderListRef}
        filter={filter}
        onFilterChange={onFilterChange}
      />
    </div>
  );
}
