import { useEffect, useState, type FormEvent } from 'react';
import { errorMessage } from '../api/error-message';
import type { SettingsApi } from '../api/settings-api';
import type { OrderWaitLimits } from '../api/types';
import { useMergeAppSettings } from '../settings/app-settings-context';
import { parseOrderWaitForm, type OrderWaitForm } from './order-wait-values';

const formOf = (limits: OrderWaitLimits): OrderWaitForm => ({
  slow: String(limits.slowMinutes),
  late: String(limits.lateMinutes),
});

/** Lê os limites gravados para os campos; a falha vira a mensagem. */
function useStoredLimits(
  settings: SettingsApi,
  setForm: (form: OrderWaitForm) => void,
  setMessage: (message: string) => void,
) {
  useEffect(() => {
    let current = true;
    settings.readSettings().then(
      (read) => current && setForm(formOf(read.orderWaitLimits)),
      (failure) => current && setMessage(errorMessage(failure)),
    );
    return () => {
      current = false;
    };
  }, [settings, setForm, setMessage]);
}

/**
 * Os dois campos dos limites do Quadro: abrem com o gravado; salvar vale na hora neste PC.
 *
 * @example const { form, setForm, submit } = useOrderWaitForm(createSettingsApi(api));
 */
export function useOrderWaitForm(settings: SettingsApi) {
  const merge = useMergeAppSettings();
  const [form, setForm] = useState<OrderWaitForm>({ slow: '', late: '' });
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useStoredLimits(settings, setForm, setMessage);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const parsed = parseOrderWaitForm(form);
    if (!parsed.ok) return setMessage(parsed.error);
    setBusy(true);
    try {
      merge(await settings.saveSettings({ orderWaitLimits: parsed.value }));
      setMessage('Limites salvos.');
    } catch (failure) {
      setMessage(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };
  return { form, setForm, message, busy, submit };
}
