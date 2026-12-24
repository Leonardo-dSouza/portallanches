import {
  Calculator,
  ChartColumn,
  LogOut,
  MessagesSquare,
  Package,
  ReceiptText,
  ShoppingBasket,
  SlidersHorizontal,
  Utensils,
} from 'lucide-react';
import { useMemo } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { useApi } from '../api/api-context';
import { createSettingsApi } from '../api/settings-api';
import { useAuth } from '../auth/auth-context';
import { CashLayoutProvider } from '../cash-layout/CashLayoutProvider';
import { LayoutSwitch } from '../cash-layout/LayoutSwitch';
import { AppSettingsProvider } from '../settings/AppSettingsProvider';

const ROLE_LABEL = { ADMIN: 'Administrador', CAIXA: 'Caixa' } as const;

/** As telas só do admin, depois de Caixa e Estoque. */
function AdminLinks() {
  return (
    <>
      <NavLink to="/analise">
        <ChartColumn aria-hidden />
        Análise
      </NavLink>
      {/* No celular (2026-11-05): Compras e Cadastros ficam escondidos na barra inferior
          para o admin acessar apenas Caixa, Estoque e Análise sem superlotar o rodapé. */}
      <NavLink to="/compras" className="shell-nav-wide">
        <ShoppingBasket aria-hidden />
        Compras
      </NavLink>
      <NavLink to="/custos" className="shell-nav-wide">
        <Calculator aria-hidden />
        Custos
      </NavLink>
      <NavLink to="/cadastros" className="shell-nav-wide">
        <SlidersHorizontal aria-hidden />
        Cadastros
      </NavLink>
      {/* Assistente do dono (2026-12-12): fica também na barra do celular, para perguntar
          de qualquer lugar. */}
      <NavLink to="/assistente">
        <MessagesSquare aria-hidden />
        Assistente
      </NavLink>
    </>
  );
}

function ShellHeader() {
  const { user, logout } = useAuth();
  return (
    <header className="shell-header">
      <strong className="brand">
        <span className="brand-mark">
          <Utensils aria-hidden />
        </span>
        {/* Abaixo de 1280 px só o ícone fica à vista (2026-12-17): o PC do caixa usa 1024×768. */}
        <span className="brand-name">PortalLanches</span>
      </strong>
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
      <LayoutSwitch />
      <button
        type="button"
        className="button button-secondary"
        title={user ? `Sair (${user.name})` : 'Sair'}
        onClick={() => void logout()}
      >
        <LogOut aria-hidden />
        {/* No celular (2026-11-05): o rótulo vira sr-only para o botão caber como tecla de ícone
              no cabeçalho compacto, mantendo o nome acessível "Sair" para leitores de tela. */}
        <span className="shell-logout-text">Sair</span>
      </button>
    </header>
  );
}

/**
 * Moldura das telas logadas: cabeçalho com usuário e botão de sair. Lê as configurações da
 * comanda (marca do artesanal e abreviações) para todas as telas.
 */
export function AppShell() {
  const api = useApi();
  const settings = useMemo(() => createSettingsApi(api), [api]);
  return (
    <CashLayoutProvider>
      <div className="shell">
        <ShellHeader />
        <main className="shell-main">
          <AppSettingsProvider settings={settings}>
            <Outlet />
          </AppSettingsProvider>
        </main>
      </div>
    </CashLayoutProvider>
  );
}
