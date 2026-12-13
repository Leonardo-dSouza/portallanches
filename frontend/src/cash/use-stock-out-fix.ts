import { useState } from 'react';
import { errorMessage } from '../api/error-message';
import { toApiQuantity } from '../api/quantity';
import type { StockApi } from '../api/stock-api';
import type { StockOutItem } from '../api/types';

/** A correção de saldo na janela "Sem estoque": um insumo por vez. */
export interface StockOutFix {
  /** O insumo com o campo "Quanto tem de verdade?" aberto; null = nenhum. */
  editingId: number | null;
  typed: string;
  error: string | null;
  busy: boolean;
  /** Abre (ou, com null, fecha) a correção de um insumo, com o campo vazio. */
  edit(supplyId: number | null): void;
  type(value: string): void;
  submit(item: StockOutItem): Promise<void>;
}

type StockOutFields = Omit<StockOutFix, 'submit'> & {
  setBusy(busy: boolean): void;
  setError(error: string | null): void;
};

function useStockOutFields(): StockOutFields {
  const [editingId, setEditingId] = useState<number | null>(null);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const edit = (supplyId: number | null) => {
    setEditingId(supplyId);
    setTyped('');
    setError(null);
  };
  const type = (value: string) => {
    setTyped(value);
    setError(null);
  };
  return { editingId, typed, error, busy, setBusy, setError, edit, type };
}

/** Grava o saldo contado e tenta de novo o que esbarrou no estoque (lançar ou salvar). */
async function saveCountThenRetry(
  fields: StockOutFields,
  save: () => Promise<void>,
  onRetrySave: () => Promise<void>,
) {
  fields.setBusy(true);
  fields.setError(null);
  try {
    await save();
    fields.edit(null);
    await onRetrySave();
  } catch (failure) {
    fields.setError(errorMessage(failure));
  } finally {
    fields.setBusy(false);
  }
}

/**
 * Estado da janela "Sem estoque no sistema": corrigir o saldo de um insumo e tentar de novo.
 *
 * @example const fix = useStockOutFix(stock, onRetrySave); fix.edit(item.supplyId);
 */
export function useStockOutFix(
  stock: StockApi,
  onRetrySave: () => Promise<void>,
): StockOutFix {
  const fields = useStockOutFields();
  const submit = async (item: StockOutItem) => {
    if (fields.busy) return;
    const quantity = toApiQuantity(fields.typed);
    if (quantity === null)
      return fields.setError(
        `Quantidade inválida "${fields.typed}": digite o número contado (ex.: 2 ou 2,5)`,
      );
    const count = {
      supplyId: item.supplyId,
      status: 'COUNTED' as const,
      quantity,
    };
    await saveCountThenRetry(
      fields,
      () => stock.saveCounts([count]),
      onRetrySave,
    );
  };
  return { ...fields, submit };
}
