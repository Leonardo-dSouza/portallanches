import { useState } from 'react';
import type { CashApi } from '../api/cash-api';
import type { Closing } from '../api/types';
import { FormError } from '../components/FormError';
import { useSubmitState } from './use-submit-state';

interface CloseDayButtonProps {
  cash: CashApi;
  onClosed(closed: Closing): void;
  /** Conta A pagar na noite (card 8): o botão fica travado até receber. */
  blocked?: boolean;
}

/** Fechar é irreversível para o caixa (só o admin reabre): pede uma segunda confirmação. */
export function CloseDayButton({
  cash,
  onClosed,
  blocked = false,
}: CloseDayButtonProps) {
  const [confirming, setConfirming] = useState(false);
  const { busy, error, run } = useSubmitState();
  const close = () =>
    run(async () => {
      onClosed(await cash.closeToday());
    });
  return (
    <div className="close-day">
      <FormError message={error} />
      {confirming ? (
        <>
          <button
            type="button"
            className="button"
            disabled={busy}
            aria-busy={busy}
            onClick={() => void close()}
          >
            Confirmar fechamento
          </button>
          <button
            type="button"
            className="button button-secondary"
            onClick={() => setConfirming(false)}
          >
            Voltar
          </button>
        </>
      ) : (
        <button
          type="button"
          className="button"
          disabled={blocked}
          onClick={() => setConfirming(true)}
        >
          Fechar o dia
        </button>
      )}
    </div>
  );
}
