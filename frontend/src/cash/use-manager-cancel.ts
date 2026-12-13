import { useState } from 'react';
import { ApiError } from '../api/api-client';
import { useAuth } from '../auth/auth-context';
import { useAppSettings } from '../settings/app-settings-context';
import { needsManager, type LockSubject } from './order-lock';
import { useSubmitState } from './use-submit-state';

export interface ManagerCancelState {
  reason: string;
  setReason(reason: string): void;
  password: string;
  setPassword(password: string): void;
  /** Mostra o campo da senha do admin (a trava vale, ou a API pediu). */
  askPassword: boolean;
  error: string | null;
  busy: boolean;
  submit(): Promise<void>;
}

/** O que a janela desfaz: o nome no aviso do motivo e a chamada à API. */
export interface ManagerCancelAction {
  /** "cancelamento" ou "estorno": entra em "Escreva o motivo do …". */
  what: string;
  run(reason: string, managerPassword?: string): Promise<unknown>;
}

/** A API pediu a senha do admin que a tela não esperava (relógio diferente). */
const isManagerRequired = (failure: unknown): boolean =>
  failure instanceof ApiError && failure.code === 'MANAGER_REQUIRED';

/** O campo da senha aparece quando a trava vale (hora e papel) ou quando a API pediu. */
function usePasswordAsk(subject: LockSubject): {
  askPassword: boolean;
  askNow(): void;
} {
  const { cashierFixMinutes } = useAppSettings();
  const role = useAuth().user?.role;
  const [now] = useState(() => new Date());
  const [asked, setAsked] = useState(false);
  const askPassword =
    asked || needsManager(subject, now, cashierFixMinutes, role);
  return { askPassword, askNow: () => setAsked(true) };
}

function useCancelInputs(): Pick<
  ManagerCancelState,
  'reason' | 'setReason' | 'password' | 'setPassword'
> {
  const [reason, setReason] = useState('');
  const [password, setPassword] = useState('');
  return { reason, setReason, password, setPassword };
}

/**
 * Desfazer com motivo e a trava do caixa (cancelar o pedido, 2026-10-15; estornar o recebimento
 * do fiado, 2026-10-25): motivo obrigatório e, fora da trava, a senha do admin. Se a API pedir a
 * senha que a tela não esperava (relógio diferente), o campo aparece.
 *
 * @example const state = useManagerCancel(order, { what: 'cancelamento', run }, onCanceled);
 */
export function useManagerCancel(
  subject: LockSubject,
  action: ManagerCancelAction,
  onDone: () => void,
): ManagerCancelState {
  const { askPassword, askNow } = usePasswordAsk(subject);
  const inputs = useCancelInputs();
  const submitting = useSubmitState();
  const submit = async () => {
    const reason = inputs.reason.trim();
    if (reason.length < 3)
      return submitting.setError(
        `Escreva o motivo do ${action.what} (ao menos 3 letras).`,
      );
    const password = inputs.password || undefined;
    const done = await submitting.run(
      async () => void (await action.run(reason, password)),
      (failure) => isManagerRequired(failure) && askNow(),
    );
    if (done) onDone();
  };
  const { error, busy } = submitting;
  return { ...inputs, askPassword, error, busy, submit };
}
