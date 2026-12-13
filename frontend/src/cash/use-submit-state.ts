import { useRef, useState } from 'react';
import { errorMessage } from '../api/error-message';

export interface SubmitState {
  busy: boolean;
  error: string | null;
  setError(message: string | null): void;
  /**
   * Roda a gravação com a tela ocupada; na falha, `onFailure` vê o erro antes da mensagem em
   * português. Devolve se deu certo; um segundo envio durante o primeiro é ignorado (false).
   */
  run(
    action: () => Promise<void>,
    onFailure?: (failure: unknown) => void,
  ): Promise<boolean>;
}

/**
 * Ocupado, erro e a trava do envio duplo dos diálogos do Caixa. A trava fica em `ref` para
 * barrar o Enter duplo antes de o React redesenhar (o mesmo cuidado do pedido, card 9).
 *
 * @example const submitting = useSubmitState(); await submitting.run(() => cash.payOrder(id, input));
 */
export function useSubmitState(): SubmitState {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sending = useRef(false);
  const run: SubmitState['run'] = async (action, onFailure) => {
    if (sending.current) return false;
    sending.current = true;
    setBusy(true);
    try {
      await action();
      return true;
    } catch (failure) {
      onFailure?.(failure);
      setError(errorMessage(failure));
      return false;
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };
  return { busy, error, setError, run };
}
