import { useState } from 'react';
import { catalogErrorMessage } from './catalog-errors';

export interface RowContext {
  onSaved(): void;
  onError(message: string): void;
}

/** A gravação de linha de `useRowAction`: devolve se deu certo. */
export type RunRow = (action: () => Promise<unknown>) => Promise<boolean>;

/**
 * Executa uma gravação de linha: marca ocupado, avisa `onSaved` no sucesso ou `onError`
 * com mensagem em português. Devolve se deu certo (para fechar o modo edição).
 */
export function useRowAction({ onSaved, onError }: RowContext) {
  const [busy, setBusy] = useState(false);
  const run: RunRow = async (action) => {
    setBusy(true);
    try {
      await action();
      onSaved();
      return true;
    } catch (failure) {
      onError(catalogErrorMessage(failure));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}
