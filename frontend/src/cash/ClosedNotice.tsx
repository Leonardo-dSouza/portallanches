import type { Closing } from '../api/types';
import { ReopenDayButton } from './ReopenDayButton';

interface ClosedNoticeProps {
  /** O que não pode ser mexido: "pedidos", "gastos". */
  what: string;
  closing: Closing;
  /** Sem ele, o aviso manda ao Relatório, onde o layout novo reabre a noite (2026-12-29). */
  onReopened?(): void;
}

/**
 * Aviso do dia fechado, com o botão de reabrir para os dois perfis: o caixa reabre a noite em
 * andamento com a senha do admin; a recusa aparece como erro no próprio botão.
 */
export function ClosedNotice({ what, closing, onReopened }: ClosedNoticeProps) {
  return (
    <div className="card notice closed-notice">
      <p>
        Dia fechado: não é possível lançar nem editar {what}.
        {!onReopened && ' Para mudar, reabra o dia no Relatório.'}
      </p>
      {onReopened && (
        <ReopenDayButton date={closing.businessDate} onReopened={onReopened} />
      )}
    </div>
  );
}
