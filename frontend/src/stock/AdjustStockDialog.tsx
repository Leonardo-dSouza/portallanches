import { Check } from 'lucide-react';
import { formatQuantity } from '../api/quantity';
import type { StockApi } from '../api/stock-api';
import type { StockItem } from '../api/types';
import { Dialog } from '../components/Dialog';
import { TextField } from '../components/TextField';
import { useAdjustStock } from './use-adjust-stock';

interface AdjustStockDialogProps {
  item: StockItem;
  stock: StockApi;
  onSaved(): void;
  onClose(): void;
}

function AdjustActions({
  saving,
  onClose,
}: {
  saving: boolean;
  onClose(): void;
}) {
  return (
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
  );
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
  const adjust = useAdjustStock(item, stock, () => {
    onSaved();
    onClose();
  });
  return (
    <Dialog title={`Ajustar ${item.name}`} onClose={onClose}>
      <form className="adjust-form" onSubmit={(e) => void adjust.submit(e)}>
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
          value={adjust.typed}
          onChange={adjust.changeTyped}
        />
        {adjust.preview && (
          <p className="adjust-preview" role="status">
            {adjust.preview}
          </p>
        )}
        {adjust.error && (
          <p className="form-error" role="alert">
            {adjust.error}
          </p>
        )}
        <AdjustActions saving={adjust.saving} onClose={onClose} />
      </form>
    </Dialog>
  );
}
