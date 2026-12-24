import { Check } from 'lucide-react';
import type { SettingsApi } from '../api/settings-api';
import { TextField } from '../components/TextField';
import { useOrderWaitForm } from './use-order-wait-form';

/**
 * Em quantos minutos em preparo o pedido fica amarelo e vermelho no Quadro (2026-12-23).
 *
 * @example <OrderWaitLimitsSetting settings={createSettingsApi(api)} />
 */
export function OrderWaitLimitsSetting({
  settings,
}: {
  settings: SettingsApi;
}) {
  const { form, setForm, message, busy, submit } = useOrderWaitForm(settings);
  return (
    <form className="card stock-warning-setting" onSubmit={submit}>
      <TextField
        label="Amarelo a partir de (minutos)"
        inputMode="numeric"
        value={form.slow}
        onChange={(slow) => setForm({ ...form, slow })}
      />
      <TextField
        label="Vermelho a partir de (minutos)"
        inputMode="numeric"
        value={form.late}
        onChange={(late) => setForm({ ...form, late })}
      />
      <button
        type="submit"
        className="button button-secondary"
        disabled={busy}
        aria-busy={busy}
      >
        <Check aria-hidden />
        Salvar limites
      </button>
      <p className="hint">Vale para o Quadro do layout novo.</p>
      {message && (
        <p className="hint" role="status">
          {message}
        </p>
      )}
    </form>
  );
}
