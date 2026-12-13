import type { LucideIcon } from 'lucide-react';

interface SubmitBackActionsProps {
  Icon: LucideIcon;
  label: string;
  busy: boolean;
  onBack(): void;
}

/** O rodapé das janelas do fiado e do A pagar: a tecla que grava e o "Voltar". */
export function SubmitBackActions({
  Icon,
  label,
  busy,
  onBack,
}: SubmitBackActionsProps) {
  return (
    <div className="dialog-actions">
      <button type="submit" className="button" disabled={busy} aria-busy={busy}>
        <Icon aria-hidden />
        {label}
      </button>
      <button
        type="button"
        className="button button-secondary"
        onClick={onBack}
      >
        Voltar
      </button>
    </div>
  );
}
