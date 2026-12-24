import { Columns3, Rows3 } from 'lucide-react';
import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Dialog } from '../components/Dialog';
import { useCashLayout } from './cash-layout-context';

const CASH_PATH = '/caixa';

function DraftQuestion({
  onStay,
  onSwitch,
}: {
  onStay(): void;
  onSwitch(): void;
}) {
  return (
    <Dialog title="Trocar de layout" onClose={onStay}>
      <p>
        Há um lançamento pela metade. Trocar de layout apaga o que foi digitado.
      </p>
      <div className="dialog-actions">
        <button
          type="button"
          className="button"
          data-autofocus
          onClick={onStay}
        >
          Continuar aqui
        </button>
        <button
          type="button"
          className="button-ghost button-danger"
          onClick={onSwitch}
        >
          Trocar e apagar
        </button>
      </div>
    </Dialog>
  );
}

/**
 * A tecla do cabeçalho que alterna entre o layout antigo e o novo do Caixa (2026-12-23). Fica fora
 * da área que troca: se a tela nova quebrar, ela ainda traz a antiga de volta.
 */
export function LayoutSwitch() {
  const { layout, available, choose, hasDraft } = useCashLayout();
  const { pathname } = useLocation();
  const [asking, setAsking] = useState(false);
  if (!available || pathname !== CASH_PATH) return null;
  const isBoard = layout === 'board';
  const label = isBoard ? 'Layout antigo' : 'Layout novo';
  const Icon = isBoard ? Rows3 : Columns3;
  const switchNow = () => {
    setAsking(false);
    choose(isBoard ? 'classic' : 'board');
  };
  return (
    <>
      <button
        type="button"
        className="button button-secondary layout-switch"
        title={label}
        onClick={() => (hasDraft() ? setAsking(true) : switchNow())}
      >
        <Icon aria-hidden />
        <span className="layout-switch-text">{label}</span>
      </button>
      {asking && (
        <DraftQuestion onStay={() => setAsking(false)} onSwitch={switchNow} />
      )}
    </>
  );
}
