import { useMemo, useState, type ReactNode } from 'react';
import { useApi } from '../api/api-context';
import { createCashApi, type CashApi } from '../api/cash-api';
import {
  createCatalogAdminApi,
  type CatalogAdminApi,
} from '../api/catalog-admin-api';
import { createProductApi, type ProductApi } from '../api/product-api';
import { createSettingsApi, type SettingsApi } from '../api/settings-api';
import { createSupplyApi, type SupplyApi } from '../api/supply-api';
import { CategoriesTab } from '../catalog/CategoriesTab';
import { DrawerSettingsTab } from '../catalog/DrawerSettingsTab';
import { ExpenseTypesTab } from '../catalog/ExpenseTypesTab';
import { IfoodSettingsTab } from '../catalog/IfoodSettingsTab';
import { MotoboyRatesTab } from '../catalog/MotoboyRatesTab';
import { OrderWaitLimitsSetting } from '../catalog/OrderWaitLimitsSetting';
import { PaymentMethodsTab } from '../catalog/PaymentMethodsTab';
import { ProductsTab } from '../catalog/ProductsTab';
import { StockWarningSetting } from '../catalog/StockWarningSetting';
import { CashierSettingsTab } from '../catalog/CashierSettingsTab';
import { PasswordsTab } from '../catalog/PasswordsTab';
import { UsersTab } from '../catalog/UsersTab';
import { createPasswordApi, type PasswordApi } from '../api/password-api';
import { createUserApi, type UserApi } from '../api/user-api';
import { SubSections } from '../components/SubSections';
import { SuppliesTab } from '../catalog/SuppliesTab';
import { TicketTab } from '../catalog/TicketTab';
import { ZonesTab } from '../catalog/ZonesTab';
import { TabBar, type TabItem } from '../components/TabBar';
import { toDateKey } from '../history/date-keys';

type CatalogTabId =
  'products' | 'supplies' | 'deliveries' | 'payments' | 'ticket';

// O cardápio é o cadastro mais usado: abre primeiro (pedido do usuário, 2026-10-07). Desde
// 2026-10-11 os cadastros pequenos ficam juntos (eram 9 abas): Categorias no Cardápio,
// Bairros e Diária em Entregas, Pagamentos e Tipos de gasto juntos, e o aviso de saldo na
// Comanda. A aba Importação saiu em 2026-10-24 (hotfix): reimportar a planilha velha recriava
// as bebidas que o usuário apagou.
const TABS: TabItem<CatalogTabId>[] = [
  { id: 'products', label: 'Cardápio' },
  { id: 'supplies', label: 'Insumos' },
  { id: 'deliveries', label: 'Entregas' },
  { id: 'payments', label: 'Pagamentos e gastos' },
  { id: 'ticket', label: 'Comanda e ajustes' },
];

interface CatalogPageProps {
  /** Só para os testes fixarem "hoje" (`AAAA-MM-DD`); em uso normal é a data local. */
  today?: string;
}

interface CatalogApis {
  cash: CashApi;
  admin: CatalogAdminApi;
  supplies: SupplyApi;
  products: ProductApi;
  settings: SettingsApi;
  passwords: PasswordApi;
  users: UserApi;
}

function useCatalogApis(): CatalogApis {
  const api = useApi();
  return useMemo(
    () => ({
      cash: createCashApi(api),
      admin: createCatalogAdminApi(api),
      supplies: createSupplyApi(api),
      products: createProductApi(api),
      settings: createSettingsApi(api),
      passwords: createPasswordApi(api),
      users: createUserApi(api),
    }),
    [api],
  );
}

function ProductsSections({ products, supplies, settings }: CatalogApis) {
  return (
    <SubSections
      sections={[
        {
          id: 'items',
          label: 'Itens',
          render: () => <ProductsTab products={products} supplies={supplies} />,
        },
        {
          id: 'categories',
          label: 'Categorias',
          render: () => <CategoriesTab products={products} />,
        },
        {
          id: 'ifood',
          label: 'iFood',
          render: () => <IfoodSettingsTab settings={settings} />,
        },
      ]}
    />
  );
}

function DeliveriesSections({
  apis,
  today,
}: {
  apis: CatalogApis;
  today: string;
}) {
  const { cash, admin, settings } = apis;
  return (
    <SubSections
      sections={[
        {
          id: 'zones',
          label: 'Bairros',
          render: () => (
            <ZonesTab cash={cash} admin={admin} settings={settings} />
          ),
        },
        {
          id: 'rates',
          label: 'Diária do motoboy',
          render: () => <MotoboyRatesTab admin={admin} today={today} />,
        },
      ]}
    />
  );
}

function PaymentsSections({ cash, admin, settings }: CatalogApis) {
  return (
    <SubSections
      sections={[
        {
          id: 'methods',
          label: 'Pagamentos',
          render: () => (
            <PaymentMethodsTab cash={cash} admin={admin} settings={settings} />
          ),
        },
        {
          id: 'drawer',
          label: 'Gaveta',
          render: () => <DrawerSettingsTab settings={settings} />,
        },
        {
          id: 'expense-types',
          label: 'Tipos de gasto',
          render: () => <ExpenseTypesTab cash={cash} admin={admin} />,
        },
      ]}
    />
  );
}

function TicketSections(apis: CatalogApis) {
  const { settings, products, passwords, users } = apis;
  return (
    <SubSections
      sections={[
        {
          id: 'ticket',
          label: 'Comanda',
          render: () => (
            <>
              <TicketTab settings={settings} products={products} />
              <StockWarningSetting settings={settings} />
            </>
          ),
        },
        {
          id: 'cashier',
          label: 'Caixa',
          render: () => (
            <>
              <CashierSettingsTab settings={settings} />
              <OrderWaitLimitsSetting settings={settings} />
            </>
          ),
        },
        {
          id: 'passwords',
          label: 'Senhas',
          render: () => <PasswordsTab passwords={passwords} />,
        },
        {
          id: 'users',
          label: 'Usuários',
          render: () => <UsersTab passwords={passwords} users={users} />,
        },
      ]}
    />
  );
}

/** O conteúdo de cada aba de `TABS`. */
const TAB_PANELS: Record<
  CatalogTabId,
  (apis: CatalogApis, today: string) => ReactNode
> = {
  products: (apis) => <ProductsSections {...apis} />,
  supplies: (apis) => <SuppliesTab supplies={apis.supplies} />,
  deliveries: (apis, today) => <DeliveriesSections apis={apis} today={today} />,
  payments: (apis) => <PaymentsSections {...apis} />,
  ticket: (apis) => <TicketSections {...apis} />,
};

/** Cadastros do admin: cada aba nova entra em `TABS` e em `TAB_PANELS`. */
export function CatalogPage({ today }: CatalogPageProps) {
  const [todayKey] = useState(() => today ?? toDateKey(new Date()));
  const apis = useCatalogApis();
  const [tab, setTab] = useState<CatalogTabId>('products');
  return (
    <section className="catalog-page">
      <header className="cash-header">
        <div>
          <p className="eyebrow">Administração</p>
          <h1>Cadastros</h1>
        </div>
      </header>
      <TabBar<CatalogTabId> tabs={TABS} active={tab} onSelect={setTab} />
      <div key={tab} className="tab-panel">
        {TAB_PANELS[tab](apis, todayKey)}
      </div>
    </section>
  );
}
