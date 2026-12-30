import { Rows3 } from 'lucide-react';
import { Component, type ReactNode } from 'react';
import { useCashLayout } from '../../cash-layout/cash-layout-context';

function BoardFailure() {
  const { fallBack } = useCashLayout();
  return (
    <div className="form-error" role="alert">
      <p>
        <strong>A tela nova teve um erro</strong>
      </p>
      <p>Se havia um lançamento pela metade, ele não foi salvo.</p>
      <button type="button" className="button" onClick={fallBack}>
        <Rows3 aria-hidden />
        Usar o layout antigo por agora
      </button>
    </div>
  );
}

/**
 * Segura um erro ao desenhar o Quadro: aviso com o layout antigo no lugar da tela branca. Recarregar a
 * página tenta o Quadro de novo.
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
