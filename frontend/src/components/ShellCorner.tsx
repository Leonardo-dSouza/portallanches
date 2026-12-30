import { Link } from 'react-router-dom';
import { useAuth } from '../auth/auth-context';
import { SettingsMenu } from './SettingsMenu';
import { useSwapKey } from './shell-bar-context';
import { ROLE_LABEL } from './shell-screens';

const SCREENS = {
  caixa: { to: '/caixa', label: 'Caixa' },
  estoque: { to: '/estoque', label: 'Estoque' },
} as const;

/**
 * No layout novo, o canto do caixa (2026-12-29, pedido do dono): uma tecla que leva à outra tela,
 * sempre no mesmo lugar, e a engrenagem. Para o admin não aparece nada: ele tem a barra de cima.
 *
 * @example <BoardTabs …><ShellCorner target="estoque" /></BoardTabs>
 */
export function ShellCorner({ target }: { target: keyof typeof SCREENS }) {
  const { user } = useAuth();
  const swaps = useSwapKey();
  if (!swaps || !user) return null;
  const { to, label } = SCREENS[target];
  return (
    <nav className="shell-corner" aria-label="Principal">
      <Link to={to} className="button button-secondary shell-swap">
        {label}
      </Link>
      <SettingsMenu>
        <p className="settings-user">
          {user.name} · {ROLE_LABEL[user.role]}
        </p>
      </SettingsMenu>
    </nav>
  );
}
