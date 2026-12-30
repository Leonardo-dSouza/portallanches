import type { InvoiceStockCandidate } from './invoice-types';
import type { ApiClient } from './api-client';
import { cancelBody } from './cancel-body';
import type {
  Closing,
  ClosingReport,
  Customer,
  CustomerInput,
  DeliveryZone,
  DrawerCount,
  Expense,
  ExpenseInput,
  ExpenseType,
  Money,
  PaymentPartInput,
  Order,
  OrderInput,
  PaymentMethod,
  PaymentMode,
  SaleMenuItem,
  SavedOrder,
  StreetZoneCount,
} from './types';
import { fiadoCalls, type FiadoCalls } from './fiado-api';
import type { ExpenseEvent } from './expense-event-types';
import type { OrderEvent } from './order-event-types';
import type { DiscountRelease, DiscountReleaseInput } from './order-types';
import type {
  SavedStaffConsumption,
  StaffConsumption,
  StaffConsumptionInput,
} from './staff-consumption-types';
import type { OrderStatus } from './types';

/** Corpo do `POST /orders/:id/payment` para receber uma conta A pagar. */
export interface PayOrderInput {
  paymentMethodId?: number;
  paymentMode?: PaymentMode;
  changeFor?: string;
  paymentParts?: PaymentPartInput[];
}

/** Chamadas do caixa do dia, tipadas, sobre o `ApiClient` injetado. */
export interface CashApi extends FiadoCalls {
  /**
   * Receber uma conta A pagar (balcão sem forma). 409 se não for mais A pagar;
   * 422 se o troco for menor que o total; 400 se a forma for inválida.
   */
  payOrder(id: number, input: PayOrderInput): Promise<Order>;
  /** Grava o troco inicial da noite (`PUT /closings/today/opening`). */
  openDrawer(amount: Money): Promise<Closing>;
  closingToday(): Promise<Closing>;
  closeToday(count?: DrawerCount): Promise<Closing>;
  reportToday(): Promise<ClosingReport>;
  listOrders(): Promise<Order[]>;
  /** O pedido salvo vem com o que o saldo do sistema não cobriu (o caixa avisa). */
  saveOrder(id: number | null, input: OrderInput): Promise<SavedOrder>;
  /**
   * Libera os descontos da comanda aberta (card 23, 2026-12-30) e traz o último valor pago: 403
   * `MANAGER_REQUIRED` para o caixa sem o código nem uma liberação ainda válida.
   */
  releaseDiscount(input: DiscountReleaseInput): Promise<DiscountRelease>;
  /**
   * Cancelar no lugar de apagar (2026-10-15): motivo obrigatório; fora da trava do caixa, a API
   * pede a senha do admin (403 `MANAGER_REQUIRED`).
   */
  cancelOrder(
    id: number,
    reason: string,
    managerPassword?: string,
  ): Promise<Order>;
  /** Só o admin desfaz o cancelamento. */
  restoreOrder(id: number): Promise<Order>;
  /** Histórico do pedido: lançado, alterado (antes → depois), status, cancelado. */
  listOrderEvents(id: number): Promise<OrderEvent[]>;
  /** Um pedido pelo id (2026-10-27): a aba Fiado abre o fiado de qualquer noite. */
  getOrder(id: number): Promise<Order>;
  /** Um passo no andamento: entrega vai até Saiu (2026-11-08, card 8); balcão vai a Entregue. */
  advanceOrderStatus(id: number, from: OrderStatus): Promise<Order>;
  /** Volta um passo (clique errado). */
  revertOrderStatus(id: number, from: OrderStatus): Promise<Order>;
  /**
   * "Motoboy acertou" (2026-12-23): a entrega em Dinheiro que saiu vai para Entregue; 409 nas
   * outras formas ou se outra tela mudou antes.
   */
  settleOrderCash(id: number, from: OrderStatus): Promise<Order>;
  listExpenses(): Promise<Expense[]>;
  saveExpense(id: number | null, input: ExpenseInput): Promise<Expense>;
  cancelExpense(id: number): Promise<Expense>;
  restoreExpense(id: number): Promise<Expense>;
  listExpenseEvents(id: number): Promise<ExpenseEvent[]>;
  /** Itens da nota de um gasto salvo sem estoque que podem entrar nele (2026-12-04). */
  listInvoiceStockCandidates(id: number): Promise<InvoiceStockCandidate[]>;
  listPaymentMethods(): Promise<PaymentMethod[]>;
  listDeliveryZones(): Promise<DeliveryZone[]>;
  createDeliveryZone(neighborhood: string, fee: string): Promise<DeliveryZone>;
  findCustomersByPhone(phone: string): Promise<Customer[]>;
  /** Sem telefone: clientes com o mesmo nome (sem acento e maiúsculas); homônimos vêm todos. */
  findCustomersByName(name: string): Promise<Customer[]>;
  saveCustomer(id: number | null, input: CustomerInput): Promise<Customer>;
  listStreets(deliveryZoneId: number | null): Promise<string[]>;
  /** Clientes por rua e bairro: o bairro de um cliente novo vem da rua. */
  listStreetZones(): Promise<StreetZoneCount[]>;
  listExpenseTypes(): Promise<ExpenseType[]>;
  /** Cardápio inteiro (o caixa filtra ativo e com preço para a comanda). */
  /** Cardápio do dia do caixa, com o preço daquele dia. */
  listMenu(): Promise<SaleMenuItem[]>;
  createExpenseType(name: string): Promise<ExpenseType>;
  listStaffConsumptions(): Promise<StaffConsumption[]>;
  saveStaffConsumption(
    id: number | null,
    input: StaffConsumptionInput,
  ): Promise<SavedStaffConsumption>;
  /** Apagar não pede senha (não mexe em dinheiro); na noite em andamento devolve o estoque. */
  deleteStaffConsumption(id: number): Promise<void>;
  /** Nomes já usados no "Para quem" (últimos 60 dias), o mais recente primeiro. */
  listConsumerNames(): Promise<string[]>;
}

/** `?date=` só quando o usuário escolheu uma data; sem ela o servidor usa "hoje". */
function withDate(path: string, date: string | null): string {
  return date === null ? path : `${path}?date=${date}`;
}

/** Gravar na noite do caixa: sem id cria (POST com a data), com id substitui (PUT). */
type SaveOnNight = <T>(
  base: string,
  id: number | null,
  body: unknown,
) => Promise<T>;

function saveOnNight(api: ApiClient, date: string | null): SaveOnNight {
  return <T>(base: string, id: number | null, body: unknown) =>
    id === null
      ? api.request<T>('POST', withDate(base, date), body)
      : api.request<T>('PUT', `${base}/${id}`, body);
}

type ClosingCalls = Pick<
  CashApi,
  'openDrawer' | 'closingToday' | 'closeToday' | 'reportToday'
>;

function closingCalls(api: ApiClient, date: string | null): ClosingCalls {
  return {
    openDrawer: (amount) =>
      api.request('PUT', withDate('/closings/today/opening', date), { amount }),
    closingToday: () => api.request('GET', withDate('/closings/today', date)),
    closeToday: (count?: DrawerCount) =>
      api.request('POST', withDate('/closings/today/close', date), count),
    reportToday: () =>
      api.request('GET', withDate('/closings/today/report', date)),
  };
}

type OrderCalls = Pick<
  CashApi,
  | 'listOrders'
  | 'saveOrder'
  | 'releaseDiscount'
  | 'payOrder'
  | 'cancelOrder'
  | 'restoreOrder'
  | 'listOrderEvents'
  | 'getOrder'
  | 'advanceOrderStatus'
  | 'revertOrderStatus'
  | 'settleOrderCash'
>;

function orderCalls(api: ApiClient, date: string | null): OrderCalls {
  return {
    listOrders: () => api.request('GET', withDate('/orders/today', date)),
    saveOrder: (id, input) => saveOnNight(api, date)('/orders', id, input),
    releaseDiscount: (input) =>
      api.request('POST', '/orders/discount-release', input),
    payOrder: (id, input) =>
      api.request('POST', `/orders/${id}/payment`, input),
    cancelOrder: (id, reason, managerPassword) =>
      api.request(
        'POST',
        `/orders/${id}/cancel`,
        cancelBody(reason, managerPassword),
      ),
    restoreOrder: (id) => api.request('POST', `/orders/${id}/restore`),
    listOrderEvents: (id) => api.request('GET', `/orders/${id}/events`),
    getOrder: (id) => api.request('GET', `/orders/${id}`),
    advanceOrderStatus: (id, from) =>
      api.request('POST', `/orders/${id}/status/next`, { from }),
    revertOrderStatus: (id, from) =>
      api.request('POST', `/orders/${id}/status/previous`, { from }),
    settleOrderCash: (id, from) =>
      api.request('POST', `/orders/${id}/cash-settlement`, { from }),
  };
}

type ExpenseCalls = Pick<
  CashApi,
  | 'listExpenses'
  | 'saveExpense'
  | 'cancelExpense'
  | 'restoreExpense'
  | 'listExpenseEvents'
  | 'listInvoiceStockCandidates'
  | 'listExpenseTypes'
  | 'createExpenseType'
>;

function expenseCalls(api: ApiClient, date: string | null): ExpenseCalls {
  return {
    listExpenses: () => api.request('GET', withDate('/expenses/today', date)),
    saveExpense: (id, input) => saveOnNight(api, date)('/expenses', id, input),
    cancelExpense: (id) => api.request('POST', `/expenses/${id}/cancel`),
    restoreExpense: (id) => api.request('POST', `/expenses/${id}/restore`),
    listExpenseEvents: (id) => api.request('GET', `/expenses/${id}/events`),
    listInvoiceStockCandidates: async (id) => {
      const found: { stockCandidates: InvoiceStockCandidate[] } =
        await api.request('GET', `/expenses/${id}/invoice-stock-candidates`);
      return found.stockCandidates;
    },
    listExpenseTypes: () => api.request('GET', '/expense-types'),
    createExpenseType: (name) =>
      api.request('POST', '/expense-types', { name }),
  };
}

type StaffConsumptionCalls = Pick<
  CashApi,
  | 'listStaffConsumptions'
  | 'saveStaffConsumption'
  | 'deleteStaffConsumption'
  | 'listConsumerNames'
>;

function staffConsumptionCalls(
  api: ApiClient,
  date: string | null,
): StaffConsumptionCalls {
  return {
    listStaffConsumptions: () =>
      api.request('GET', withDate('/staff-consumptions/today', date)),
    saveStaffConsumption: (id, input) =>
      saveOnNight(api, date)('/staff-consumptions', id, input),
    deleteStaffConsumption: (id) =>
      api.request('DELETE', `/staff-consumptions/${id}`),
    listConsumerNames: () => api.request('GET', '/staff-consumptions/names'),
  };
}

type CustomerCalls = Pick<
  CashApi,
  | 'findCustomersByPhone'
  | 'findCustomersByName'
  | 'saveCustomer'
  | 'listStreets'
  | 'listStreetZones'
>;

function customerCalls(api: ApiClient): CustomerCalls {
  return {
    findCustomersByPhone: (phone) =>
      api.request('GET', `/customers?phone=${encodeURIComponent(phone)}`),
    findCustomersByName: (name) =>
      api.request('GET', `/customers?name=${encodeURIComponent(name)}`),
    saveCustomer: (id, input) =>
      id === null
        ? api.request('POST', '/customers', input)
        : api.request('PUT', `/customers/${id}`, input),
    listStreets: (deliveryZoneId) =>
      api.request(
        'GET',
        deliveryZoneId === null
          ? '/customers/streets'
          : `/customers/streets?deliveryZoneId=${deliveryZoneId}`,
      ),
    listStreetZones: () => api.request('GET', '/customers/street-zones'),
  };
}

type MenuCalls = Pick<
  CashApi,
  'listPaymentMethods' | 'listMenu' | 'listDeliveryZones' | 'createDeliveryZone'
>;

function menuCalls(api: ApiClient, date: string | null): MenuCalls {
  return {
    listPaymentMethods: () => api.request('GET', '/payment-methods'),
    listMenu: () => api.request('GET', withDate('/products/for-sale', date)),
    listDeliveryZones: () => api.request('GET', '/delivery-zones'),
    createDeliveryZone: (neighborhood, fee) =>
      api.request('POST', '/delivery-zones', { neighborhood, fee }),
  };
}

/**
 * @param date data escolhida (`YYYY-MM-DD`) ou `null` para o "hoje" do servidor.
 * @example const cash = createCashApi(api, '2026-09-20'); const orders = await cash.listOrders();
 */
export function createCashApi(
  api: ApiClient,
  date: string | null = null,
): CashApi {
  return {
    ...closingCalls(api, date),
    ...orderCalls(api, date),
    ...expenseCalls(api, date),
    ...staffConsumptionCalls(api, date),
    ...customerCalls(api),
    ...menuCalls(api, date),
    ...fiadoCalls(api, date),
  };
}
