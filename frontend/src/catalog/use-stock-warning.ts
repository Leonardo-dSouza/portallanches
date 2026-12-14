import { useEffect, useState, type FormEvent } from 'react';
import { errorMessage } from '../api/error-message';
import type { SettingsApi } from '../api/settings-api';
import { parseStockWarning } from './stock-warning-values';

type StockWarningApi = Pick<SettingsApi, 'readSettings' | 'saveSettings'>;
type ShowMessage = (message: string | null) => void;

/** Lê o aviso gravado para o campo; a falha vira a mensagem. */
function useStoredWarning(
  settings: StockWarningApi,
  setTyped: (typed: string) => void,
  setMessage: ShowMessage,
) {
  useEffect(() => {
    let current = true;
    settings.readSettings().then(
      (read) => current && setTyped(String(read.lowStockWarning)),
      (failure) => current && setMessage(errorMessage(failure)),
    );
    return () => {
      current = false;
    };
  }, [settings, setTyped, setMessage]);
}

async function saveWarning(
  settings: StockWarningApi,
  typed: string,
  ui: { setMessage: ShowMessage; setBusy(busy: boolean): void },
) {
  const parsed = parseStockWarning(typed);
  if (!parsed.ok) return ui.setMessage(parsed.error);
  ui.setBusy(true);
  try {
    await settings.saveSettings({ lowStockWarning: parsed.value });
    ui.setMessage('Aviso de saldo salvo.');
  } catch (failure) {
    ui.setMessage(errorMessage(failure));
  } finally {
    ui.setBusy(false);
  }
}

/**
 * O campo "Mostrar o saldo no caixa abaixo de": abre com o valor gravado e grava no Salvar.
 *
 * @example const warning = useStockWarning(createSettingsApi(api)); <form onSubmit={warning.submit}>
 */
export function useStockWarning(settings: StockWarningApi) {
  const [typed, setTyped] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useStoredWarning(settings, setTyped, setMessage);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    await saveWarning(settings, typed, { setMessage, setBusy });
  };
  return { typed, setTyped, message, busy, submit };
}
