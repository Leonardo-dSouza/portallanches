import { Rows3 } from 'lucide-react';
import { Component, type ReactNode } from 'react';
import { useCashLayout } from '../../cash-layout/cash-layout-context';

function BoardFailure() {
  const { choose } = useCashLayout();
  return (
    <div className="form-error" role="alert">
      <p>
        <strong>A tela nova teve um erro</strong>
      </p>
      <p>Se havia um lançamento pela metade, ele não foi salvo.</p>
      <button
        type="button"
        className="button"
        onClick={() => choose('classic')}
      >
        <Rows3 aria-hidden />
        Voltar ao layout antigo
      </button>
    </div>
  );
}

/**
 * Segura um erro ao desenhar o layout novo: aviso com a volta no lugar da tela branca. Trocar de
 * layout desmonta a barreira, então voltar ao novo tenta desenhar de novo.
 */
export class BoardErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? <BoardFailure /> : this.props.children;
  }
}
