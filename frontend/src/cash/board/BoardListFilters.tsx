import { Search } from 'lucide-react';
import type { CashDay } from '../use-cash-day';
import {
  hasSelection,
  paymentOptions,
  quickCounts,
  typeOptions,
  withPayment,
  withQuick,
  type OrderCriteria,
} from '../order-filters';
import { FilterSelect, QuickKey } from '../OrderFilters';
import {
  ALL_BOARD_ORDERS,
  stageOptions,
  type BoardListCriteria,
} from './list-criteria';

interface BoardListFiltersProps {
  day: CashDay;
  criteria: BoardListCriteria;
  onChange(criteria: BoardListCriteria): void;
}

const SEARCH_LABEL = 'Buscar por nome ou número';

function SearchField({
  text,
  onType,
}: {
  text: string;
  onType(text: string): void;
}) {
  return (
    <label className="board-search">
      <Search aria-hidden />
      <input
        type="search"
        aria-label={SEARCH_LABEL}
        placeholder={SEARCH_LABEL}
        value={text}
        onChange={(event) => onType(event.target.value)}
      />
    </label>
  );
}

/**
 * Os filtros da lista de sempre, com Despachado separado de Entregue e a busca, que se somam.
 * Todos limpa tudo.
 *
 * @example <BoardListFilters day={day} criteria={ALL_BOARD_ORDERS} onChange={setCriteria} />
 */
export function BoardListFilters(props: BoardListFiltersProps) {
  const { day, criteria, onChange } = props;
  const { base, stage } = criteria;
  const { orders, paymentMethods } = day;
  const counts = quickCounts(orders, day.fiadoDue.length);
  const setBase = (next: OrderCriteria) =>
    onChange({ ...criteria, base: next });
  const isAll = base.quick === 'all' && !hasSelection(base) && stage === null;
  return (
    <div className="order-filters" role="group" aria-label="Filtrar pedidos">
      <QuickKey
        label="Todos"
        count={counts.all}
        pressed={isAll}
        onPress={() => onChange(ALL_BOARD_ORDERS)}
      />
      <QuickKey
        label="A pagar"
        count={counts.open}
        pressed={base.quick === 'open'}
        onPress={() => setBase(withQuick(base, 'open'))}
      />
      <FilterSelect
        label="Pagamento"
        options={paymentOptions(orders, paymentMethods)}
        value={base.paymentMethodId}
        onChange={(id) => setBase(withPayment(base, id))}
      />
      <FilterSelect
        label="Tipo"
        options={typeOptions(orders)}
        value={base.type}
        onChange={(type) => setBase({ ...base, type })}
      />
      <FilterSelect
        label="Status"
        options={stageOptions(orders)}
        value={stage}
        onChange={(next) => onChange({ ...criteria, stage: next })}
      />
      <SearchField
        text={criteria.text}
        onType={(text) => onChange({ ...criteria, text })}
      />
    </div>
  );
}
