import { Check } from 'lucide-react';
import type { SettingsApi } from '../api/settings-api';
import { TextField } from '../components/TextField';
import { useStockWarning } from './use-stock-warning';

/**
 * Aviso de saldo do caixa (pedido do usuário, 2026-10-09): a bebida mostra quanto resta na
 * busca quando tiver menos que este número.
 */
export function StockWarningSetting({ settings }: { settings: SettingsApi }) {
  const { typed, setTyped, message, busy, submit } = useStockWarning(settings);
  return (
    <form className="card stock-warning-setting" onSubmit={submit}>
      <TextField
        label="Mostrar o saldo no caixa abaixo de (unidades; 0 = nunca)"
        inputMode="numeric"
        value={typed}
        onChange={setTyped}
      />
      <button
        type="submit"
        className="button button-secondary"
        disabled={busy}
        aria-busy={busy}
      >
        <Check aria-hidden />
        Salvar aviso
      </button>
      {message && (
        <p className="hint" role="status">
          {message}
        </p>
      )}
    </form>
  );
}
