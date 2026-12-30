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
 * O item das configurações que alterna entre o layout antigo e o novo do Caixa (2026-12-23). Se
 * a tela nova quebrar, a barra de cima volta com ele (`useOwnShellBar`) e traz a antiga de volta.
 *
 * @example <LayoutSwitch onSwitched={closeMenu} />
 */
export function LayoutSwitch({ onSwitched }: { onSwitched?(): void }) {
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
    onSwitched?.();
  };
  return (
    <>
      <button
        type="button"
        className="settings-item"
        onClick={() => (hasDraft() ? setAsking(true) : switchNow())}
      >
        <Icon aria-hidden />
        {label}
      </button>
      {asking && (
        <DraftQuestion onStay={() => setAsking(false)} onSwitch={switchNow} />
      )}
    </>
  );
}
