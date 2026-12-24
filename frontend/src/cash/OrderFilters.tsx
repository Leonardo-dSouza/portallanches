import type { Order, PaymentMethod } from '../api/types';
import {
  hasSelection,
  paymentOptions,
  quickCounts,
  statusOptions,
  typeOptions,
  withPayment,
  withQuick,
  type FilterOption,
  type OrderCriteria,
} from './order-filters';

interface OrderFiltersProps {
  orders: Order[];
  methods: PaymentMethod[];
  /** Fiados de outras noites a cobrar nesta: somam no A pagar. */
  dueCount: number;
  active: OrderCriteria;
  onChange(criteria: OrderCriteria): void;
}

interface QuickKeyProps {
  label: string;
  count: number;
  pressed: boolean;
  onPress(): void;
}

/**
 * Tecla de filtro com a contagem (Todos, A pagar); a lista do layout novo usa a mesma.
 *
 * @example <QuickKey label="Todos" count={14} pressed onPress={clear} />
 */
export function QuickKey({ label, count, pressed, onPress }: QuickKeyProps) {
  return (
    <button
      type="button"
      className="toggle-key toggle-key-sm"
      aria-pressed={pressed}
      onClick={onPress}
    >
      {label}
      <span className="toggle-key-count">{count}</span>
    </button>
  );
}

interface FilterSelectProps<T extends string | number> {
  /** Aparece no seletor sem escolha ("Pagamento") e dá o nome para o leitor de tela. */
  label: string;
  options: FilterOption<T>[];
  value: T | null;
  onChange(value: T | null): void;
}

/**
 * Seletor nativo com cara de tecla: abre a lista no clique (mouse) e anda nas setas (teclado).
 * Com uma escolha fica escuro, como a tecla apertada; o 1º item volta para "todos".
 *
 * @example <FilterSelect label="Tipo" options={typeOptions(orders)} value={type} onChange={setType} />
 */
export function FilterSelect<T extends string | number>(
  props: FilterSelectProps<T>,
) {
  const { label, options, value, onChange } = props;
  const pick = (raw: string) =>
    onChange(
      options.find((option) => String(option.value) === raw)?.value ?? null,
    );
  return (
    <select
      className="order-filter-select"
      aria-label={`Filtrar por ${label.toLowerCase()}`}
      data-active={value !== null || undefined}
      value={value === null ? '' : String(value)}
      onChange={(event) => pick(event.target.value)}
    >
      <option value="">{label}</option>
      {options.map((option) => (
        <option key={option.value} value={String(option.value)}>
          {option.label} ({option.count})
        </option>
      ))}
    </select>
  );
}

/**
 * Em cima da lista de pedidos (2026-12-17): Todos e A pagar com a contagem, e os seletores de
 * pagamento, tipo e status, que se somam. Todos limpa tudo.
 *
 * @example <OrderFilters orders={day.orders} methods={day.paymentMethods} dueCount={0} active={ALL_ORDERS} onChange={setCriteria} />
 */
export function OrderFilters(props: OrderFiltersProps) {
  const { orders, methods, active, onChange } = props;
  const counts = quickCounts(orders, props.dueCount);
  return (
    <div className="order-filters" role="group" aria-label="Filtrar pedidos">
      <QuickKey
        label="Todos"
        count={counts.all}
        pressed={active.quick === 'all' && !hasSelection(active)}
        onPress={() => onChange(withQuick(active, 'all'))}
      />
      <QuickKey
        label="A pagar"
        count={counts.open}
        pressed={active.quick === 'open'}
        onPress={() => onChange(withQuick(active, 'open'))}
      />
      <FilterSelect
        label="Pagamento"
        options={paymentOptions(orders, methods)}
        value={active.paymentMethodId}
        onChange={(id) => onChange(withPayment(active, id))}
      />
      <FilterSelect
        label="Tipo"
        options={typeOptions(orders)}
        value={active.type}
        onChange={(type) => onChange({ ...active, type })}
      />
      <FilterSelect
        label="Status"
        options={statusOptions(orders)}
        value={active.status}
        onChange={(status) => onChange({ ...active, status })}
      />
    </div>
  );
}
