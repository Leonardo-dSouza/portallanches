import { Check } from 'lucide-react';
import { Dialog } from '../components/Dialog';

export interface StockConfirmEntry {
  label: string;
}

interface ExpenseStockConfirmProps {
  entries: StockConfirmEntry[];
  busy: boolean;
  onConfirm(): void;
  onCancel(): void;
}

/**
 * Confirmação rápida ao salvar um gasto que soma itens no estoque: Enter confirma, Esc volta.
 * Só abre no momento de salvar, nunca sozinha.
 *
 * @example <ExpenseStockConfirm entries={[{ label: '48 Pão de Hambúrguer' }]} busy={false} onConfirm={save} onCancel={close} />
 */
export function ExpenseStockConfirm({
  entries,
  busy,
  onConfirm,
  onCancel,
}: ExpenseStockConfirmProps) {
  const summary = entries.map((e) => e.label).join(', ');
  return (
    <Dialog
      title="Vai entrar no estoque"
      onClose={busy ? undefined : onCancel}
    >
      <p>{`Vai entrar no estoque: ${summary}. Confirma?`}</p>
      <div className="dialog-actions">
        <button
          type="button"
          className="button button-secondary"
          onClick={onCancel}
          disabled={busy}
        >
          Voltar
        </button>
        <button
          type="button"
          className="button"
          data-autofocus
          onClick={onConfirm}
          disabled={busy}
          aria-busy={busy}
        >
          <Check aria-hidden />
          Confirmar
        </button>
      </div>
    </Dialog>
  );
}
