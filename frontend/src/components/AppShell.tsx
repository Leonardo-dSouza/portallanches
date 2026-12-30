import {
  Calculator,
  ChartColumn,
  MessagesSquare,
  Package,
  ReceiptText,
  ShoppingBasket,
  SlidersHorizontal,
} from 'lucide-react';
import { useMemo } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { useApi } from '../api/api-context';
import { createSettingsApi } from '../api/settings-api';
import { useAuth } from '../auth/auth-context';
import { CashLayoutProvider } from '../cash-layout/CashLayoutProvider';
import { AppSettingsProvider } from '../settings/AppSettingsProvider';
import { SettingsMenu } from './SettingsMenu';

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
