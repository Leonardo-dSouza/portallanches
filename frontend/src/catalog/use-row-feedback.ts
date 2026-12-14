import { useState } from 'react';
import type { RowContext } from './use-row-action';

/**
 * O aviso da última gravação de linha de um cadastro: gravar certo apaga o aviso e recarrega a
 * lista; `clear` apaga ao abrir outra ficha.
 *
 * @example const feedback = useRowFeedback(list.reload); <Row context={feedback.context} />
 */
export function useRowFeedback(reload: () => void) {
  const [error, setError] = useState<string | null>(null);
  const context: RowContext = {
    onSaved: () => {
      setError(null);
      reload();
    },
    onError: setError,
  };
  return { error, clear: () => setError(null), context };
}
