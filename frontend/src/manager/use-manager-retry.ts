import { useState } from 'react';
import { ApiError } from '../api/api-client';
import { errorMessage } from '../api/error-message';

/** Uma ação que o caixa só faz com o código do gerente (cancelar fora da trava, reabrir…). */
export type ManagedAction = (managerPassword?: string) => Promise<void>;

interface PendingAction {
  action: ManagedAction;
  /** O que o código vai liberar, na janela ("Reabrir a noite de 14/10"). */
  reason: string;
}

export interface ManagerRetry {
  /** O que a janela do código mostra; null = janela fechada. */
  reason: string | null;
  error: string | null;
  busy: boolean;
  /** Tenta sem o código; se a API pedir (`MANAGER_REQUIRED`), abre a janela e repete com ele. */
  run(action: ManagedAction, reason: string): Promise<void>;
  /** Já se sabe que precisa: abre a janela direto. */
  ask(action: ManagedAction, reason: string): void;
  submit(password: string): Promise<void>;
  cancel(): void;
}

const codeOf = (failure: unknown) =>
  failure instanceof ApiError ? failure.code : null;

/** Código errado ou tentativas demais: o aviso fica na própria janela. */
const staysInDialog = (failure: unknown) =>
  codeOf(failure) === 'MANAGER_DENIED' ||
  (failure instanceof ApiError && failure.status === 429);

/** A janela do código: a ação que espera por ele e o aviso de código errado. */
function useManagerDialog() {
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ask = (action: ManagedAction, reason: string) => {
    setError(null);
    setPending({ action, reason });
  };
  return { pending, setPending, error, setError, ask };
}

type ManagerDialog = ReturnType<typeof useManagerDialog>;

/** Tenta sem o código; só o `MANAGER_REQUIRED` abre a janela, o resto vai para `onError`. */
async function tryWithoutCode(
  pending: PendingAction,
  ask: ManagerDialog['ask'],
  onError: (message: string) => void,
): Promise<void> {
  try {
    await pending.action();
  } catch (failure) {
    if (codeOf(failure) === 'MANAGER_REQUIRED')
      return ask(pending.action, pending.reason);
    onError(errorMessage(failure));
  }
}

/** Código errado fica na janela; qualquer outra recusa fecha a janela e vai para `onError`. */
function reportCodeFailure(
  failure: unknown,
  dialog: ManagerDialog,
  onError: (message: string) => void,
): void {
  if (staysInDialog(failure)) return dialog.setError(errorMessage(failure));
  dialog.setPending(null);
  onError(errorMessage(failure));
}

/** Repete a ação que espera com o código digitado. */
function useCodeSubmit(
  dialog: ManagerDialog,
  onError: (message: string) => void,
) {
  const [busy, setBusy] = useState(false);
  const submit = async (password: string) => {
    if (!dialog.pending) return;
    setBusy(true);
    try {
      await dialog.pending.action(password);
      dialog.setPending(null);
    } catch (failure) {
      reportCodeFailure(failure, dialog, onError);
    } finally {
      setBusy(false);
    }
  };
  return { busy, submit };
}

/**
 * O código do gerente digitado na hora no PC do caixa (2026-10-15). Erro que não é do código vai
 * para `onError`, como qualquer outra recusa da ação.
 *
 * @example const retry = useManagerRetry(setError); void retry.run((pw) => cash.cancelOrder(id, reason, pw), 'Cancelar o #12');
 */
export function useManagerRetry(
  onError: (message: string) => void,
): ManagerRetry {
  const dialog = useManagerDialog();
  const { busy, submit } = useCodeSubmit(dialog, onError);
  return {
    reason: dialog.pending?.reason ?? null,
    error: dialog.error,
    busy,
    run: (action, reason) =>
      tryWithoutCode({ action, reason }, dialog.ask, onError),
    ask: dialog.ask,
    submit,
    cancel: () => dialog.setPending(null),
  };
}
