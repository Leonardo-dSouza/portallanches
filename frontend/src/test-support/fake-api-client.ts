import type { AnalyticsReport } from '../api/analytics-types';
import { ApiError, type ApiClient, type HttpMethod } from '../api/api-client';
import type {
  AppSettings,
  CategoryProductOrder,
  Closing,
  ClosingStatus,
  Customer,
  DeliveryZone,
  DrawerReport,
  Expense,
  ExpenseType,
  MotoboyRate,
  ProductCost,
  StockItem,
  Supply,
  SupplySection,
  Order,
  PaymentMethod,
  PaymentMethodTotal,
  PeriodReport,
  Product,
  ProductCategory,
  ProductInput,
  SaleMenuItem,
  StockOutItem,
  StockShortfall,
  SupplyMovementsReport,
  UserRole,
} from '../api/types';
import { searchFakeCustomers } from './fake-customer-search';
import { fakeDayView } from './fake-day-view';
import { fakeOrderRoute, type FakeOrderStore } from './fake-orders';
import { fakeCategoryRoute } from './fake-categories';
import { fakeMenuForSale, fakeProductFrom } from './fake-products';
import { fakeStreets, fakeStreetZones } from './fake-street-zones';
import { DEFAULT_APP_SETTINGS } from '../settings/app-settings-context';
import { requireFakeManager } from './fake-manager';
import type { ExpenseEvent } from '../api/expense-event-types';
import type { OrderEvent } from '../api/order-event-types';
import { fakeDayReport } from './fake-report';
import { FAKE_USERS, fakeUsersRoute } from './fake-users';
import type {
  ExpenseInvoiceDetail,
  InvoicePreview,
  InvoiceStockCandidate,
} from '../api/invoice-types';
import {
  fakeExpenseInvoiceRoute,
  type FakeExpenseStore,
} from './fake-expense-invoices';
import { fakeExpenseRoute } from './fake-expenses';
import { fakeCatalogRoute, type FakeCatalogStore } from './fake-catalog-routes';
import { fakeStaffConsumptionRoute } from './fake-staff-consumptions';
import type { StaffConsumption } from '../api/staff-consumption-types';
import { FakePurchaseData, fakePurchaseRoute } from './fake-purchases';
import { FakeCostData, fakeCostRoute } from './fake-cost-routes';
import { FakeAssistantData, fakeAssistantRoute } from './fake-assistant-routes';
import { FakeFiadoData, fakeFiadoRoute } from './fake-fiado';
import { fakeStockRoute, type FakeStockStore } from './fake-stock';

interface RecordedCall {
  method: HttpMethod;
  path: string;
  body?: unknown;
}

type Body = Record<string, unknown>;

/** Um pedido ao fake já separado em método, caminho, corpo, consulta e o id do 2º trecho. */
interface FakeRequest {
  method: HttpMethod;
  path: string;
  body: Body;
  query: string;
  id: number;
}

type ExactCall = (body: Body, query: string) => unknown;
type PrefixCall = (request: FakeRequest) => unknown;

/** Não é rota de dia (o `undefined` não serve: há rotas que respondem sem corpo). */
const NOT_A_DAY_ROUTE = Symbol('not-a-day-route');

const dateOf = (query: string) => new URLSearchParams(query).get('date');

const DAY_ROUTE = /^\/closings\/(\d{4}-\d{2}-\d{2})\/(close|reopen)$/;
const DAY_VIEW_ROUTE =
  /^\/closings\/(\d{4}-\d{2}-\d{2})\/(orders|expenses|staff-consumptions|report)$/;
const TODAY = '2026-09-22';

/** API em memória com as rotas do caixa do dia; guarda as chamadas para os testes conferirem. */
export class FakeApiClient
  implements
    ApiClient,
    FakeOrderStore,
    FakeExpenseStore,
    FakeStockStore,
    FakeCatalogStore
{
  readonly calls: RecordedCall[] = [];
  loginFails = false;
  role: UserRole = 'CAIXA';
  cancelNeedsManager = false;
  editNeedsManager = false;
  users = structuredClone(FAKE_USERS);
  adminPassword = 'admin123';
  managerPin: string | null = null;
  orderEvents: Record<number, OrderEvent[]> = {};
  pastOrders: Order[] = [];
  periodReport: PeriodReport | null = null;
  /** Dias sem fechamento: a visão do dia (`/closings/:data/...`) responde 404. */
  daysWithoutClosing: string[] = [];
  /** Resposta do `GET /analytics`; null = a API falha (500). */
  analyticsReport: AnalyticsReport | null = null;
  periodFails = false;
  /** Data que o servidor recusa (403), como a janela de 7 dias do caixa. */
  rejectDate: string | null = null;
  closingStatus: ClosingStatus = 'OPEN';
  openingCash: string | null = '30.00';
  openDrawerRefusal: string | null = null;
  /** A gaveta do relatório; sem ela, o fake não pede contagem. */
  drawer?: DrawerReport;
  /** A noite que o servidor devolve sem data. */
  currentNight = TODAY;
  /** Fechar de madrugada: a noite que passa a ser a atual (regressão 2026-12-21). */
  nightAfterClose: string | null = null;
  closedNights: string[] = [];
  /** Mensagem do 403 ao reabrir (ex.: caixa num dia que não é o último); null = reabre. */
  reopenRefusal: string | null = null;
  paymentMethods: PaymentMethod[] = [
    {
      id: 1,
      name: 'PIX',
      active: true,
      sortOrder: 0,
      isCardTerminal: false,
      isCash: false,
      isFiado: false,
      isIfood: false,
    },
    {
      id: 2,
      name: 'Dinheiro',
      active: true,
      sortOrder: 1,
      isCardTerminal: false,
      isCash: true,
      isFiado: false,
      isIfood: false,
    },
  ];
  /** `byPaymentMethod` do relatório do dia (o fake não soma por forma). */
  reportPayments: PaymentMethodTotal[] = [];
  zones: DeliveryZone[] = [
    {
      id: 1,
      neighborhood: 'Monterrey',
      neighborhoodKey: 'monterrey',
      fee: '3.00',
      active: true,
      requiresDeliveryCode: false,
    },
  ];
  expenseTypes: ExpenseType[] = [
    { id: 1, name: 'Gás', nameKey: 'gas', active: true },
  ];
  rates: MotoboyRate[] = [];
  customers: Customer[] = [];
  supplies: Supply[] = [];
  supplySections: SupplySection[] = [
    { id: 1, name: 'Geladeira', sortOrder: 1, active: true },
    { id: 3, name: 'Refrigerantes', sortOrder: 3, active: true },
  ];
  productCategories: ProductCategory[] = [
    {
      id: 1,
      name: 'Tradicional',
      sortOrder: 1,
      active: true,
      addonCategoryId: null,
      choiceCategoryId: null,
      fixedCostPercent: null,
      profitPercent: null,
    },
    {
      id: 2,
      name: 'Artesanal',
      sortOrder: 2,
      active: true,
      addonCategoryId: null,
      choiceCategoryId: null,
      fixedCostPercent: null,
      profitPercent: null,
    },
  ];
  products: Product[] = [];
  settings: AppSettings = structuredClone(DEFAULT_APP_SETTINGS);
  /** O que o backend responde ao gravar pedido: o que o saldo do sistema não cobriu. */
  stockShortfalls: StockShortfall[] = [];
  /** Se preenchido, `POST /orders` ou `PUT /orders/:id` responde 409 `STOCK_OUT`. */
  stockOutItems: StockOutItem[] = [];
  /** Pedidos gravados na noite em andamento (nascem Em preparo; o caixa imprime). */
  liveOrders = true;
  /** Cardápio do caixa por dia (preço antigo de um caixa atrasado); sem entrada = `products`. */
  saleMenus: Record<string, SaleMenuItem[]> = {};
  /** Opções de cada categoria de escolha, na ordem das teclas (Cadastros → Categorias). */
  productOrders: Record<number, CategoryProductOrder[]> = {};
  stockItems: StockItem[] = [];
  stockMovementsReports = new Map<number, SupplyMovementsReport>();
  orders: Order[] = [];
  productCosts: ProductCost[] = [];
  discountReleases: string[] = [];
  expenses: Expense[] = [];
  expenseEvents: Record<number, ExpenseEvent[]> = {};
  invoicePreviews: Record<string, InvoicePreview | ApiError> = {};
  invoiceDetails: Record<number, ExpenseInvoiceDetail> = {};
  invoiceStockCandidates: Record<number, InvoiceStockCandidate[]> = {};
  purchases = new FakePurchaseData();
  costs = new FakeCostData();
  assistant = new FakeAssistantData();
  fiado = new FakeFiadoData();
  staffConsumptions: StaffConsumption[] = [];
  /** Resposta do `GET /staff-consumptions/names` (sugestões do "Para quem"). */
  consumerNames: string[] = [];
  private nextId = 100;

  takeId(): number {
    return this.nextId++;
  }

  get lines(): string[] {
    return this.calls.map((call) => `${call.method} ${call.path}`);
  }

  async request<T>(
    method: HttpMethod,
    path: string,
    body?: unknown,
  ): Promise<T> {
    this.calls.push({ method, path, body });
    const [barePath, query = ''] = path.split('?');
    const date = new URLSearchParams(query).get('date');
    if (date !== null && date === this.rejectDate)
      throw new ApiError(
        403,
        'Perfil CAIXA só acessa hoje e os 7 dias anteriores',
      );
    return this.route(method, barePath, (body ?? {}) as Body, query) as T;
  }

  /** Rotas de método + caminho exatos (vêm antes dos prefixos, como antes vinham na lista). */
  private readonly exactCalls = new Map<string, ExactCall>([
    ['POST /auth/login', () => this.login()],
    ['GET /closings/today', (_body, query) => this.closing(dateOf(query))],
    [
      'PUT /closings/today/opening',
      (body, query) => this.openDrawer(body.amount as string, dateOf(query)),
    ],
    ['POST /closings/today/close', () => this.closeDay()],
    ['GET /closings/today/report', () => this.report()],
    [
      'GET /products/for-sale',
      (_body, query) =>
        fakeMenuForSale(
          this.products,
          this.saleMenus,
          dateOf(query),
          this.productCategories,
        ),
    ],
  ]);

  /** Rotas que casam só pelo caminho, com qualquer método. */
  private readonly pathCalls = new Map<string, ExactCall>([
    ['/analytics', () => this.analytics()],
    [
      '/customers/streets',
      (_body, query) => fakeStreets(this.customers, query),
    ],
    ['/customers/street-zones', () => fakeStreetZones(this.customers)],
  ]);

  /** Rotas por prefixo do caminho, na ordem em que são tentadas. */
  private readonly prefixCalls: [string, PrefixCall][] = [
    ['/reports', () => this.period()],
    ['/orders', (r) => fakeOrderRoute(this, r.method, r.path, r.id, r.body)],
    ['/fiado', (r) => fakeFiadoRoute(this.fiado, r.method, r.path, r.body)],
    ['/users', (r) => fakeUsersRoute(this, r.method, r.path, r.body)],
    ['/supplies', (r) => this.stockRoute(r)],
    ['/stock', (r) => this.stockRoute(r)],
    [
      '/product-categories',
      (r) => this.categoryRoute(r.method, r.path, r.body),
    ],
    ['/products', (r) => this.productRoute(r.method, r.id, r.body)],
    ['/customers', (r) => this.customerRoute(r.method, r.id, r.body, r.query)],
    [
      '/expenses',
      (r) => fakeExpenseRoute(this, r.method, r.path, r.id, r.body),
    ],
    [
      '/staff-consumptions',
      (r) => fakeStaffConsumptionRoute(this, r.method, r.path, r.id, r.body),
    ],
    [
      '/expense-invoices',
      (r) => fakeExpenseInvoiceRoute(this, r.method, r.path, r.body),
    ],
    [
      '/purchases',
      (r) =>
        fakePurchaseRoute(
          this.purchases,
          r.method,
          r.path,
          r.query,
          r.body,
          this.invoiceDetails,
        ),
    ],
    [
      '/costs',
      (r) => fakeCostRoute(this.costs, r.method, r.path, r.query, r.body),
    ],
    [
      '/assistant',
      (r) => fakeAssistantRoute(this.assistant, r.method, r.path, r.body),
    ],
  ];

  private route(
    method: HttpMethod,
    path: string,
    body: Body,
    query: string,
  ): unknown {
    const key = `${method} ${path}`;
    const exact = this.exactCalls.get(key) ?? this.pathCalls.get(path);
    if (exact) return exact(body, query);
    const day = this.dayRoute(method, path, body);
    if (day !== NOT_A_DAY_ROUTE) return day;
    const request = {
      method,
      path,
      body,
      query,
      id: Number(path.split('/')[2]),
    };
    const prefixed = this.prefixCalls.find(([prefix]) =>
      path.startsWith(prefix),
    );
    if (prefixed) return prefixed[1](request);
    return fakeCatalogRoute(this, method, path, key, body);
  }

  /** O dia de outra data: a vista (GET) e fechar ou reabrir (POST). */
  private dayRoute(method: HttpMethod, path: string, body: Body): unknown {
    const dayView = DAY_VIEW_ROUTE.exec(path);
    if (method === 'GET' && dayView)
      return fakeDayView(this, dayView[1], dayView[2]);
    const dayRoute = DAY_ROUTE.exec(path);
    if (method === 'POST' && dayRoute)
      return this.setDay(dayRoute[1], dayRoute[2], body);
    return NOT_A_DAY_ROUTE;
  }

  private stockRoute(r: FakeRequest): unknown {
    return fakeStockRoute(this, r.method, r.path, r.body, r.query);
  }

  private login(): unknown {
    if (this.loginFails) throw new ApiError(401, 'Credenciais inválidas');
    return { token: 't1', user: { id: 2, name: 'Maria', role: this.role } };
  }

  private period(): PeriodReport {
    if (this.periodFails) throw new ApiError(500, 'Falha ao gerar o relatório');
    if (!this.periodReport)
      throw new Error('FakeApiClient: defina periodReport');
    return this.periodReport;
  }

  private analytics(): AnalyticsReport {
    if (this.analyticsReport) return this.analyticsReport;
    throw new ApiError(500, 'Falha ao gerar a análise');
  }

  /** Fechar/reabrir por data: atualiza o dia de hoje e a linha do período, se houver. */
  private setDay(date: string, action: string, body: unknown) {
    if (action === 'reopen' && this.reopenRefusal)
      throw new ApiError(403, this.reopenRefusal);
    if (action === 'reopen') requireFakeManager(this.role, body);
    const status: ClosingStatus = action === 'close' ? 'CLOSED' : 'OPEN';
    if (date === TODAY) this.closingStatus = status;
    this.periodReport?.days.forEach((day) => {
      if (day.businessDate === date) day.status = status;
    });
    return { id: 10, businessDate: date, status };
  }

  private openDrawer(amount: string, date: string | null = null): Closing {
    if (this.openDrawerRefusal) throw new ApiError(409, this.openDrawerRefusal);
    this.openingCash = amount;
    return this.closing(date);
  }

  private closing(date: string | null = null): Closing {
    const businessDate = date ?? this.currentNight;
    return {
      id: 10,
      businessDate,
      status: this.closedNights.includes(businessDate)
        ? 'CLOSED'
        : this.closingStatus,
      openingCash: this.openingCash,
    };
  }

  private closeDay() {
    if (this.nightAfterClose === null) {
      this.closingStatus = 'CLOSED';
      return this.closing();
    }
    this.closedNights.push(this.currentNight);
    const closed = this.closing();
    this.currentNight = this.nightAfterClose;
    this.closingStatus = 'OPEN';
    this.openingCash = null;
    return closed;
  }

  /** Relatório do dia (o fake não soma por forma; `reportPayments` define as formas). */
  report() {
    return fakeDayReport(this);
  }

  /** Categorias: lista, criação, edição e ordem (`fake-categories.ts`, como o backend). */
  private categoryRoute(method: HttpMethod, path: string, body: Body): unknown {
    const productOrder = /^\/product-categories\/(\d+)\/product-order$/.exec(
      path,
    );
    if (productOrder)
      return this.productOrderRoute(Number(productOrder[1]), method, body);
    const result = fakeCategoryRoute(
      this.productCategories,
      method,
      path,
      body,
    );
    this.productCategories = result.categories;
    return result.response;
  }

  /** As teclas da escolha (2026-11-08): GET devolve a ordem; PUT grava a ordem dos `ids`. */
  private productOrderRoute(
    categoryId: number,
    method: HttpMethod,
    body: Body,
  ) {
    const current = this.productOrders[categoryId] ?? [];
    if (method === 'GET') return current;
    const ids = body.ids as number[];
    const next = ids.map((id, index) => ({
      ...current.find((option) => option.id === id)!,
      sortOrder: index + 1,
    }));
    this.productOrders[categoryId] = next;
    return next;
  }

  /** Lanches: lista e gravação (`fakeProductFrom` junta categoria e insumos como o backend). */
  private productRoute(method: HttpMethod, id: number, body: Body): unknown {
    if (method === 'GET') return this.products;
    const productId = method === 'PUT' ? id : this.nextId++;
    const input = body as unknown as ProductInput;
    const { productCategories: categories, supplies, products } = this;
    const existing = this.products.find((p) => p.id === productId);
    const product = fakeProductFrom(
      input,
      productId,
      categories,
      supplies,
      products,
      existing,
    );
    this.products = [
      ...this.products.filter((p) => p.id !== product.id),
      product,
    ];
    return product;
  }

  /** Busca (telefone ou nome), cadastro e atualização, como `/customers` do backend. */
  private customerRoute(
    method: HttpMethod,
    id: number,
    body: Body,
    query: string,
  ): unknown {
    if (method === 'GET') return searchFakeCustomers(this.customers, query);
    const customer = {
      ...(body as unknown as Omit<Customer, 'id'>),
      id: method === 'PUT' ? id : this.nextId++,
    };
    this.customers =
      method === 'PUT'
        ? this.customers.map((c) => (c.id === id ? customer : c))
        : [...this.customers, customer];
    return customer;
  }
}
