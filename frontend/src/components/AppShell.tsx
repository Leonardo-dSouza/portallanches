import { Package, ReceiptText } from 'lucide-react';
import { useMemo, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { useApi } from '../api/api-context';
import { createSettingsApi } from '../api/settings-api';
import { useAuth } from '../auth/auth-context';
import { CashLayoutProvider } from '../cash-layout/CashLayoutProvider';
import { AppSettingsProvider } from '../settings/AppSettingsProvider';
import { SettingsMenu } from './SettingsMenu';
import { ShellBarContext } from './shell-bar-context';
import { ADMIN_SCREENS, ROLE_LABEL } from './shell-screens';

/** No celular os ícones viram a barra de baixo; no computador fica só o texto. */
function AdminLinks() {
  return ADMIN_SCREENS.map(({ to, label, Icon, wideOnly }) => (
    <NavLink
      key={to}
      to={to}
      className={wideOnly ? 'shell-nav-wide' : undefined}
    >
      <Icon aria-hidden />
      {label}
    </NavLink>
  ));
}

function ShellHeader() {
  const { user } = useAuth();
  return (
    <header className="shell-header">
      {/* Sem ícone (2026-12-29, pedido do dono); na faixa do PC do caixa o nome também sai. */}
      <strong className="brand">PortalLanches</strong>
      <nav className="shell-nav" aria-label="Principal">
        <NavLink to="/caixa">
          <ReceiptText aria-hidden />
          Caixa
        </NavLink>
        <NavLink to="/estoque">
          <Package aria-hidden />
          Estoque
        </NavLink>
        {user?.role === 'ADMIN' && <AdminLinks />}
      </nav>
      <span className="shell-user">
        {user?.name} · {user ? ROLE_LABEL[user.role] : ''}
      </span>
      <SettingsMenu />
    </header>
  );
}

/**
 * Moldura das telas logadas: cabeçalho com usuário e configurações. Lê as configurações da
 * comanda (marca do artesanal e abreviações) para todas as telas. Para o caixa no layout novo, a
 * tela traz a própria navegação e o cabeçalho sai (`useOwnShellBar`).
 */
export function AppShell() {
  const api = useApi();
  const settings = useMemo(() => createSettingsApi(api), [api]);
  const [ownBar, setOwnBar] = useState(false);
  return (
    <CashLayoutProvider>
      <div className="shell">
        {!ownBar && <ShellHeader />}
        <main className="shell-main">
          <ShellBarContext.Provider value={setOwnBar}>
            <AppSettingsProvider settings={settings}>
              <Outlet />
            </AppSettingsProvider>
          </ShellBarContext.Provider>
        </main>
      </div>
    </CashLayoutProvider>
  );
}
