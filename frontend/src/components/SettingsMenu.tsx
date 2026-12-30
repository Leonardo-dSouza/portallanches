import { LogOut } from 'lucide-react';
import { useId, useRef, useState, type ReactNode } from 'react';
import { useAuth } from '../auth/auth-context';
import { useDismiss } from '../calendar/use-dismiss';
import { LayoutSwitch } from '../cash-layout/LayoutSwitch';
import { GearSixIcon } from './phosphor-icons';

function LogoutItem() {
  const { user, logout } = useAuth();
  return (
    <button
      type="button"
      className="settings-item"
      title={user ? `Sair (${user.name})` : 'Sair'}
      onClick={() => void logout()}
    >
      <LogOut aria-hidden />
      Sair
    </button>
  );
}

/**
 * A tecla de configurações do cabeçalho (2026-12-29): junta o que se usa pouco, trocar o layout do
 * Caixa e sair da conta. `children` entra em cima (o usuário e as telas do admin, na linha do Caixa).
 *
 * @example <SettingsMenu />
 */
export function SettingsMenu({ children }: { children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const close = (returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) trigger.current?.focus();
  };
  useDismiss(menu, (reason) => open && close(reason === 'escape'));
  return (
    <div className="settings-menu" ref={menu}>
      <button
        ref={trigger}
        type="button"
        className="button button-secondary"
        title="Configurações"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((current) => !current)}
      >
        <GearSixIcon aria-hidden />
        <span className="sr-only">Configurações</span>
      </button>
      {open && (
        <div className="settings-panel" id={panelId}>
          {children}
          <LayoutSwitch onSwitched={() => close(true)} />
          <LogoutItem />
        </div>
      )}
    </div>
  );
}
