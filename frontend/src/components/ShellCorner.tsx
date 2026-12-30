import { Link } from 'react-router-dom';
import { useAuth } from '../auth/auth-context';
import { SettingsMenu } from './SettingsMenu';
import { ADMIN_SCREENS, ROLE_LABEL } from './shell-screens';

/**
 * O que era a barra de cima, no fim da linha das abas do Caixa (2026-12-29, escolha do dono): o
 * Estoque à vista e, na engrenagem, o usuário, as telas do admin, o layout e o Sair.
 *
 * @example <BoardTabs …><ShellCorner /></BoardTabs>
 */
export function ShellCorner() {
  const { user } = useAuth();
  return (
    <nav className="shell-corner" aria-label="Principal">
      <Link to="/estoque" className="shell-corner-link">
        Estoque
      </Link>
      <SettingsMenu>
        {user && (
          <p className="settings-user">
            {user.name} · {ROLE_LABEL[user.role]}
          </p>
        )}
        {user?.role === 'ADMIN' && (
          <div className="settings-screens">
            {ADMIN_SCREENS.map(({ to, label }) => (
              <Link key={to} to={to} className="settings-item">
                {label}
              </Link>
            ))}
          </div>
        )}
      </SettingsMenu>
    </nav>
  );
}
