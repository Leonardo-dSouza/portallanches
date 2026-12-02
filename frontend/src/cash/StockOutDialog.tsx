import { Check, SlidersHorizontal } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { errorMessage } from '../api/error-message';
import { formatQuantity, toApiQuantity } from '../api/quantity';
import type { StockApi } from '../api/stock-api';
import type { StockOutItem } from '../api/types';
import { Dialog } from '../components/Dialog';
import { TextField } from '../components/TextField';

interface StockOutDialogProps {
  items: StockOutItem[];
  stock: StockApi;
  onRetrySave(): Promise<void>;
  onCancel(): void;
}

interface StockOutRowProps {
  item: StockOutItem;
  editing: boolean;
  busy: boolean;
  typed: string;
  onTypedChange(value: string): void;
  onStartEdit(): void;
  onCancelEdit(): void;
  onSubmit(event: FormEvent): void;
}

function StockOutRow({
  item,
  editing,
  busy,
  typed,
  onTypedChange,
  onStartEdit,
  onCancelEdit,
  onSubmit,
}: StockOutRowProps) {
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
            onClick={onStartEdit}
            disabled={busy}
          >
            <SlidersHorizontal aria-hidden />
            Corrigir saldo
          </button>
        )}
      </div>
      {editing && (
        <form className="stock-out-fix" onSubmit={onSubmit}>
          <TextField
            label="Quanto tem de verdade?"
            inputMode="decimal"
            data-autofocus
            value={typed}
            onChange={onTypedChange}
          />
          <div className="dialog-actions">
            <button
              type="button"
              className="button button-secondary button-sm"
              onClick={onCancelEdit}
              disabled={busy}
            >
              Voltar
            </button>
            <button
              type="submit"
              className="button button-sm"
              disabled={busy}
              aria-busy={busy}
            >
              <Check aria-hidden />
              Salvar saldo e tentar novamente
            </button>
          </div>
        </form>
      )}
    </li>
  );
}

/**
 * Pop-up exibido só ao tentar salvar um pedido ao vivo quando algum insumo controlado
 * está sem saldo suficiente no sistema (409 `STOCK_OUT`). Permite tirar o item (voltar
 * para a comanda) ou corrigir o saldo e repetir o salvar.
 *
 * @example <StockOutDialog items={items} stock={stock} onRetrySave={retry} onCancel={dismiss} />
 */
export function StockOutDialog({
  items,
  stock,
  onRetrySave,
  onCancel,
}: StockOutDialogProps) {
  const [editingId, setEditingId] = useState<number | null>(null);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (item: StockOutItem, event: FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (busy) return;
    const parsed = toApiQuantity(typed);
    if (parsed === null) {
      setError(
        `Quantidade inválida "${typed}": digite o número contado (ex.: 2 ou 2,5)`,
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await stock.saveCounts([
        { supplyId: item.supplyId, status: 'COUNTED', quantity: parsed },
      ]);
      setEditingId(null);
      setTyped('');
      await onRetrySave();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog title="Sem estoque no sistema" onClose={onCancel}>
      <p className="hint">
        Ajuste o saldo conferindo o estoque físico ou tire o item do pedido.
      </p>
      <ul className="stock-out-list">
        {items.map((item) => (
          <StockOutRow
            key={item.supplyId}
            item={item}
            editing={editingId === item.supplyId}
            busy={busy}
            typed={typed}
            onTypedChange={(value) => {
              setTyped(value);
              if (error) setError(null);
            }}
            onStartEdit={() => {
              setEditingId(item.supplyId);
              setTyped('');
              setError(null);
            }}
            onCancelEdit={() => {
              setEditingId(null);
              setTyped('');
              setError(null);
            }}
            onSubmit={(event) => void handleSubmit(item, event)}
          />
        ))}
      </ul>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="dialog-actions">
        <button
          type="button"
          className="button button-secondary"
          onClick={onCancel}
          disabled={busy}
        >
          Tirar do pedido
        </button>
      </div>
    </Dialog>
  );
}
