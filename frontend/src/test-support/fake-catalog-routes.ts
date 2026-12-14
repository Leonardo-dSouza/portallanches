import type { HttpMethod } from '../api/api-client';
import type {
  AppSettings,
  DeliveryZone,
  ExpenseType,
  MotoboyRate,
  PaymentMethod,
} from '../api/types';
import {
  assertNameFree,
  fakePaymentFrom,
  reorderedPayments,
  withSavedPayment,
} from './fake-payments';

/** O que as rotas de cadastro e configurações leem e trocam no `FakeApiClient`. */
export interface FakeCatalogStore {
  zones: DeliveryZone[];
  expenseTypes: ExpenseType[];
  paymentMethods: PaymentMethod[];
  rates: MotoboyRate[];
  settings: AppSettings;
  takeId(): number;
}

type Body = Record<string, unknown>;

/**
 * `POST|PUT /delivery-zones` e `/expense-types` do fake, como o backend: nome repetido é 409 na
 * edição; a chave é o nome em minúsculas.
 *
 * @example fakeCatalogWrite(api, 'POST', '/delivery-zones', { neighborhood: 'Centro', fee: '4.00' })
 */
export function fakeCatalogWrite(
  store: FakeCatalogStore,
  method: string,
  path: string,
  body: Body,
): DeliveryZone | ExpenseType | undefined {
  const id = Number(path.split('/')[2]);
  if (path === '/delivery-zones' && method === 'POST')
    return addZone(store, body);
  if (path === '/expense-types' && method === 'POST')
    return addType(store, body);
  if (method !== 'PUT') return undefined;
  if (path.startsWith('/delivery-zones/')) return updateZone(store, id, body);
  if (path.startsWith('/expense-types/')) return updateType(store, id, body);
  return undefined;
}

type CatalogCall = (store: FakeCatalogStore, body: Body) => unknown;

/** Rotas de caminho exato (método + caminho). */
const CATALOG_CALLS = new Map<string, CatalogCall>([
  ['GET /payment-methods', (store) => store.paymentMethods],
  ['GET /delivery-zones', (store) => store.zones],
  ['GET /expense-types', (store) => store.expenseTypes],
  // Antes do PUT por id, como no controller do backend.
  [
    'PUT /payment-methods/order',
    (store, body) =>
      (store.paymentMethods = reorderedPayments(
        store.paymentMethods,
        body.ids as number[],
      )),
  ],
  ['POST /payment-methods', addPayment],
  ['GET /motoboy-rates', (store) => store.rates],
  ['POST /motoboy-rates', saveRate],
  ['GET /settings', (store) => store.settings],
  // Parcial como no backend: cada tela manda só o que é dela.
  [
    'PUT /settings',
    (store, body) =>
      (store.settings = { ...store.settings, ...body } as AppSettings),
  ],
]);

export function fakeCatalogRoute(
  store: FakeCatalogStore,
  method: HttpMethod,
  path: string,
  key: string,
  body: Body,
): unknown {
  const call = CATALOG_CALLS.get(key);
  if (call) return call(store, body);
  const catalogWrite = fakeCatalogWrite(store, method, path, body);
  if (catalogWrite) return catalogWrite;
  if (method === 'PUT' && path.startsWith('/payment-methods/'))
    return updatePayment(store, Number(path.split('/')[2]), body);
  return undefined;
}

function addPayment(store: FakeCatalogStore, body: Body): PaymentMethod {
  const method = fakePaymentFrom(body, store.takeId());
  store.paymentMethods = withSavedPayment(store.paymentMethods, method, 'POST');
  return method;
}

function updatePayment(
  store: FakeCatalogStore,
  id: number,
  body: Body,
): PaymentMethod {
  const method = fakePaymentFrom(body, id);
  store.paymentMethods = withSavedPayment(store.paymentMethods, method, 'PUT');
  return method;
}

/** Grupo + data repetidos trocam o valor da linha (como o backend). */
function saveRate(store: FakeCatalogStore, body: Body): MotoboyRate {
  const dayGroup = body.dayGroup as MotoboyRate['dayGroup'];
  const effectiveFrom = String(body.effectiveFrom);
  const existing = store.rates.find(
    (r) => r.dayGroup === dayGroup && r.effectiveFrom === effectiveFrom,
  );
  const rate = {
    id: existing?.id ?? store.takeId(),
    dayGroup,
    amount: String(body.amount),
    effectiveFrom,
    createdById: 1,
  };
  store.rates = existing
    ? store.rates.map((r) => (r === existing ? rate : r))
    : [...store.rates, rate];
  return rate;
}

function updateZone(store: FakeCatalogStore, id: number, body: Body) {
  const neighborhood = String(body.neighborhood);
  assertNameFree(
    store.zones.filter((z) => z.id !== id).map((z) => z.neighborhood),
    neighborhood,
  );
  const zone = {
    ...store.zones.find((z) => z.id === id)!,
    neighborhood,
    neighborhoodKey: neighborhood.toLowerCase(),
    fee: String(body.fee),
    active: Boolean(body.active),
    requiresDeliveryCode: Boolean(body.requiresDeliveryCode),
  };
  store.zones = store.zones.map((z) => (z.id === id ? zone : z));
  return zone;
}

function updateType(store: FakeCatalogStore, id: number, body: Body) {
  const name = String(body.name);
  assertNameFree(
    store.expenseTypes.filter((t) => t.id !== id).map((t) => t.name),
    name,
  );
  const type = {
    ...store.expenseTypes.find((t) => t.id === id)!,
    name,
    nameKey: name.toLowerCase(),
    active: Boolean(body.active),
  };
  store.expenseTypes = store.expenseTypes.map((t) => (t.id === id ? type : t));
  return type;
}

function addZone(store: FakeCatalogStore, body: Body): DeliveryZone {
  const neighborhood = String(body.neighborhood);
  const zone = {
    id: store.takeId(),
    neighborhood,
    neighborhoodKey: neighborhood.toLowerCase(),
    fee: String(body.fee),
    active: true,
    requiresDeliveryCode: false,
  };
  store.zones = [...store.zones, zone];
  return zone;
}

function addType(store: FakeCatalogStore, body: Body): ExpenseType {
  const name = String(body.name);
  const type = {
    id: store.takeId(),
    name,
    nameKey: name.toLowerCase(),
    active: true,
  };
  store.expenseTypes = [...store.expenseTypes, type];
  return type;
}
