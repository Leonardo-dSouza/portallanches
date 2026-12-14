import { useState, type FormEvent } from 'react';
import { errorMessage } from '../api/error-message';
import { toApiQuantity } from '../api/quantity';
import type { StockApi } from '../api/stock-api';
import type { StockItem } from '../api/types';
import { adjustPreview } from './stock-view';

/** Só o gravar contagem: a janela não lê o estoque. */
type CountSaver = Pick<StockApi, 'saveCounts'>;

export interface AdjustStockState {
  typed: string;
  /** Digitar apaga o erro da tentativa anterior. */
  changeTyped(value: string): void;
  /** "No sistema 8 → 5 (−3)"; null enquanto o número digitado não vale. */
  preview: string | null;
  error: string | null;
  saving: boolean;
  submit(event: FormEvent): Promise<void>;
}

/** Grava o número contado como contagem `COUNTED`; a recusa da API vira o erro da janela. */
function useCountSave(item: StockItem, stock: CountSaver, onDone: () => void) {
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const save = async (quantity: string) => {
    setSaving(true);
    setError(null);
    try {
      await stock.saveCounts([
        { supplyId: item.supplyId, status: 'COUNTED', quantity },
      ]);
      onDone();
    } catch (failure) {
      setError(errorMessage(failure));
      setSaving(false);
    }
  };
  return { error, setError, saving, save };
}

const invalidQuantity = (typed: string) =>
  `Quantidade inválida "${typed}": digite o número contado (ex.: 36 ou 2,5)`;

/**
 * O ajuste direto do saldo: o número real contado, a diferença antes de confirmar e o envio.
 *
 * @example const adjust = useAdjustStock(item, stock, () => { onSaved(); onClose(); });
 */
export function useAdjustStock(
  item: StockItem,
  stock: CountSaver,
  onDone: () => void,
): AdjustStockState {
  const [typed, setTyped] = useState('');
  const { error, setError, saving, save } = useCountSave(item, stock, onDone);
  const parsed = toApiQuantity(typed);
  return {
    typed,
    changeTyped: (value) => {
      setTyped(value);
      if (error) setError(null);
    },
    preview: parsed !== null ? adjustPreview(item.quantity, parsed) : null,
    error,
    saving,
    submit: async (event) => {
      event.preventDefault();
      if (saving) return;
      if (parsed === null) return setError(invalidQuantity(typed));
      await save(parsed);
    },
  };
}
