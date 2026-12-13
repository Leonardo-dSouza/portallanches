import { Check, SlidersHorizontal } from 'lucide-react';
import type { FormEvent } from 'react';
import { formatQuantity } from '../api/quantity';
import type { StockApi } from '../api/stock-api';
import type { StockOutItem } from '../api/types';
import { Dialog } from '../components/Dialog';
import { TextField } from '../components/TextField';
import { FormError } from '../components/FormError';
import { useStockOutFix, type StockOutFix } from './use-stock-out-fix';

export type StockOutMode = 'save' | 'add';

interface StockOutDialogProps {
  items: StockOutItem[];
  stock: StockApi;
  /** 'add' = ao lançar o item ("Salvar saldo e continuar"); 'save' = ao salvar 409 ("Salvar saldo e tentar novamente"). */
  mode?: StockOutMode;
  onRetrySave(): Promise<void>;
  onCancel(): void;
}

interface StockOutRowProps {
  item: StockOutItem;
  mode: StockOutMode;
  fix: StockOutFix;
  autofocus: boolean;
}

/** "Quanto tem de verdade?": grava o saldo contado e tenta de novo. */
function StockOutFixForm({ item, mode, fix }: StockOutRowProps) {
  const confirmLabel =
    mode === 'add'
      ? 'Salvar saldo e continuar'
      : 'Salvar saldo e tentar novamente';
  const submit = (event: FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    void fix.submit(item);
  };
  return (
    <form className="stock-out-fix" onSubmit={submit}>
      <TextField
        label="Quanto tem de verdade?"
        inputMode="decimal"
        autoFocus
        value={fix.typed}
        onChange={fix.type}
      />
      <div className="dialog-actions">
        <button
          type="button"
          className="button button-secondary button-sm"
          onClick={() => fix.edit(null)}
          disabled={fix.busy}
        >
          Voltar
        </button>
        <button
          type="submit"
          className="button button-sm"
          disabled={fix.busy}
          aria-busy={fix.busy}
        >
          <Check aria-hidden />
          {confirmLabel}
        </button>
      </div>
    </form>
  );
}

function StockOutRow(props: StockOutRowProps) {
  const { item, fix } = props;
  const editing = fix.editingId === item.supplyId;
  return (
    <li className="stock-out-row">
      <div className="stock-out-row-head">
        <span>
          {`${item.supplyName} — tem ${formatQuantity(item.available)}, o pedido pede ${formatQuantity(item.needed)}`}
        </span>
        {!editing && (
          <button
            type="button"
            className="button button-secondary button-sm"
            data-autofocus={props.autofocus || undefined}
            onClick={() => fix.edit(item.supplyId)}
            disabled={fix.busy}
          >
            <SlidersHorizontal aria-hidden />
            Corrigir saldo
          </button>
        )}
      </div>
      {editing && <StockOutFixForm {...props} />}
    </li>
  );
}

/**
 * Pop-up exibido ao lançar um item sem saldo suficiente no cardápio (`mode="add"`) ou ao
 * tentar salvar um pedido ao vivo sem saldo (`mode="save"`, 409 `STOCK_OUT`).
 *
 * @example <StockOutDialog items={items} stock={stock} mode="add" onRetrySave={continueAdd} onCancel={dismiss} />
 */
export function StockOutDialog({
  items,
  stock,
  mode = 'save',
  onRetrySave,
  onCancel,
}: StockOutDialogProps) {
  const fix = useStockOutFix(stock, onRetrySave);
  return (
    <Dialog title="Sem estoque no sistema" onClose={onCancel}>
      <p className="hint">
        Ajuste o saldo conferindo o estoque físico ou tire o item do pedido.
      </p>
      <ul className="stock-out-list">
        {items.map((item, index) => (
          <StockOutRow
            key={item.supplyId}
            item={item}
            mode={mode}
            fix={fix}
            autofocus={index === 0}
          />
        ))}
      </ul>
      <FormError message={fix.error} />
      <div className="dialog-actions">
        <button
          type="button"
          className="button button-secondary"
          onClick={onCancel}
          disabled={fix.busy}
        >
          Tirar do pedido
        </button>
      </div>
    </Dialog>
  );
}
