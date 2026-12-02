import { Check } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { errorMessage } from '../api/error-message';
import { formatQuantity, toApiQuantity } from '../api/quantity';
import type { StockApi } from '../api/stock-api';
import type { StockItem } from '../api/types';
import { Dialog } from '../components/Dialog';
import { TextField } from '../components/TextField';
import { adjustPreview } from './stock-view';

interface AdjustStockDialogProps {
  item: StockItem;
  stock: StockApi;
  onSaved(): void;
  onClose(): void;
}

/**
 * Ajuste direto do saldo de um insumo: pede o número real contado, mostra a diferença
 * antes de confirmar e grava como contagem `COUNTED`.
 *
 * @example <AdjustStockDialog item={item} stock={stock} onSaved={reload} onClose={close} />
 */
export function AdjustStockDialog({
  item,
  stock,
  onSaved,
  onClose,
}: AdjustStockDialogProps) {
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const parsed = toApiQuantity(typed);
  const preview =
    parsed !== null ? adjustPreview(item.quantity, parsed) : null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    if (parsed === null) {
      setError(
        `Quantidade inválida "${typed}": digite o número contado (ex.: 36 ou 2,5)`,
      );
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await stock.saveCounts([
        { supplyId: item.supplyId, status: 'COUNTED', quantity: parsed },
      ]);
      onSaved();
      onClose();
    } catch (failure) {
      setError(errorMessage(failure));
      setSaving(false);
    }
  };

  return (
    <Dialog title={`Ajustar ${item.name}`} onClose={onClose}>
      <form className="adjust-form" onSubmit={(e) => void submit(e)}>
        <p className="hint">
          No sistema agora:{' '}
          <strong>
            {formatQuantity(item.quantity)} {item.countUnit}
          </strong>
        </p>
        <TextField
          label="Quanto tem de verdade?"
          inputMode="decimal"
          data-autofocus
          value={typed}
          onChange={(value) => {
            setTyped(value);
            if (error) setError(null);
          }}
        />
        {preview && (
          <p className="adjust-preview" role="status">
            {preview}
          </p>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-actions">
          <button
            type="button"
            className="button button-secondary"
            onClick={onClose}
            disabled={saving}
          >
            Cancelar
          </button>
          <button
            type="submit"
            className="button"
            disabled={saving}
            aria-busy={saving}
          >
            <Check aria-hidden />
            Confirmar ajuste
          </button>
        </div>
      </form>
    </Dialog>
  );
}
