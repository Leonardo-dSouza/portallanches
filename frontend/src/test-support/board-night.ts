import type { Order, OrderItem, PaymentMethod } from '../api/types';
import { FakeApiClient } from './fake-api-client';
import { FIADO_METHOD } from './fake-fiado';
import { orderFixture } from './order-fixture';

/** 20:52 em Brasília: a hora das imagens aprovadas do Quadro. */
export const BOARD_NOW = new Date('2026-09-22T23:52:00Z');

/**
 * Passa o 0,6 s em que as teclas de etapa não respondem (o `Date` dos specs do quadro é parado).
 *
 * @example await pressIn(card(9), 'Despachar'); passStepLock();
 */
export const passStepLock = () => vi.setSystemTime(Date.now() + 600);

const CASH = 2;
const CARD = 3;
const IFOOD = 5;

const method = (
  id: number,
  name: string,
  fields: Partial<PaymentMethod>,
): PaymentMethod => ({ ...FIADO_METHOD, isFiado: false, id, name, ...fields });

const EXTRA_METHODS: PaymentMethod[] = [
  method(CARD, 'Maquininha', { isCardTerminal: true, sortOrder: 3 }),
  FIADO_METHOD,
  method(IFOOD, 'iFood', { isIfood: true, sortOrder: 9 }),
];

const ZONES = ['Centro', 'Vila Rosa', 'Jardim Novo'];

/** Há quantos minutos (antes de `BOARD_NOW`) o pedido está na etapa. */
const minutesAgo = (minutes: number): string =>
  new Date(BOARD_NOW.getTime() - minutes * 60_000).toISOString();

const item = (
  quantity: number,
  productName: string,
  unitPrice: string,
  fields: Partial<OrderItem> = {},
): OrderItem =>
  ({
    productId: 1,
    productName,
    categoryName: 'Tradicional',
    menuNumber: null,
    quantity,
    unitPrice,
    note: null,
    choice: null,
    addons: [],
    removals: [],
    bundleItems: [],
    ...fields,
  }) as OrderItem;

/** Um pedido da noite do quadro: número, há quantos minutos na etapa e o resto. */
export function nightOrder(
  dayNumber: number,
  minutes: number,
  fields: Partial<Order>,
): Order {
  const since = minutesAgo(minutes);
  return orderFixture({
    id: dayNumber,
    dayNumber,
    createdAt: since,
    statusChangedAt: since,
    items: [item(1, 'Hot Dog', '17.90')],
    ...fields,
  });
}

const delivery = (
  dayNumber: number,
  minutes: number,
  customerName: string,
  zoneId: number,
  fields: Partial<Order>,
): Order =>
  nightOrder(dayNumber, minutes, {
    type: 'DELIVERY',
    customerName,
    deliveryZoneId: zoneId,
    deliveryFee: '5.00',
    ...fields,
  });

const CHEDDAR_NO_ONION: Partial<OrderItem> = {
  addons: [
    {
      productId: 900,
      productName: 'Add cheddar',
      quantity: 2,
      unitPrice: '3.00',
    },
  ] as OrderItem['addons'],
  removals: [{ supplyId: 1, supplyName: 'Cebola' }],
};

const deliveries = (): Order[] => [
  delivery(4, 40, 'Renato', 2, {
    status: 'OUT_FOR_DELIVERY',
    paymentMethodId: CASH,
    amount: '58.30',
  }),
  delivery(7, 52, 'Paulo', 3, {
    paymentMethodId: CASH,
    changeFor: '150.00',
    amount: '126.60',
    items: [item(2, 'X Tudo', '53.30'), item(1, 'Coca-Cola 2L', '15.00')],
  }),
  delivery(9, 41, 'Marina', 1, {
    prepaid: true,
    amount: '54.80',
    items: [item(2, 'X Bacon Salada', '21.90', CHEDDAR_NO_ONION)],
  }),
  delivery(12, 31, 'Davi', 2, {
    prepaid: true,
    amount: '27.20',
    items: [item(1, 'Hot Bacon', '22.20')],
  }),
  delivery(13, 22, 'Sônia', 1, {
    paymentMethodId: CARD,
    paymentMode: 'CREDIT',
    amount: '49.40',
    items: [
      item(1, 'X Salada', '17.60'),
      item(1, 'Bauru', '17.10'),
      item(1, 'Guaraná 1L', '9.70'),
    ],
  }),
  delivery(14, 9, 'Otávio', 3, {
    paymentMethodId: CASH,
    amount: '40.80',
    items: [item(2, 'Hot Dog', '17.90')],
  }),
  delivery(15, 3, 'Lia', 2, {
    prepaid: true,
    amount: '32.30',
    items: [item(1, 'X Egg Salada', '19.30'), item(1, 'Coca-Cola 600', '8.00')],
  }),
];

const counters = (): Order[] => [
  nightOrder(5, 27, {
    customerName: 'Jorge',
    diningOption: 'EAT_IN',
    paymentMethodId: null,
    status: 'DELIVERED',
    amount: '39.20',
  }),
  nightOrder(8, 34, {
    customerName: 'Mesa da frente',
    diningOption: 'EAT_IN',
    paymentMethodId: null,
    amount: '34.10',
    items: [item(1, 'X Salada', '17.60'), item(1, 'Misto Quente', '16.50')],
  }),
  nightOrder(10, 14, {
    type: 'IFOOD',
    ifoodCode: '4821',
    paymentMethodId: IFOOD,
    amount: '55.80',
    items: [item(1, 'Combo 2', '37.90'), item(1, 'Hot Dog', '17.90')],
  }),
  nightOrder(11, 6, {
    customerName: 'Rita',
    paymentMethodId: CARD,
    paymentMode: 'CREDIT',
    amount: '21.40',
    items: [item(1, 'X Frango Salada', '21.40')],
  }),
];

/**
 * A noite das imagens aprovadas: 6 entregas e 3 de balcão/iFood em preparo, #4 em Dinheiro com o
 * motoboy e #5 a pagar. Nomes e valores inventados.
 *
 * @example const api = boardNightApi(); await renderCashier(api, undefined, undefined, '/caixa', 'board');
 */
export function boardNightApi(api = new FakeApiClient()): FakeApiClient {
  api.paymentMethods = [...api.paymentMethods, ...EXTRA_METHODS];
  api.zones = ZONES.map((neighborhood, index) => ({
    id: index + 1,
    neighborhood,
    neighborhoodKey: neighborhood.toLowerCase(),
    fee: '5.00',
    active: true,
    requiresDeliveryCode: false,
  }));
  api.orders = [...deliveries(), ...counters()].sort((a, b) => a.id - b.id);
  return api;
}
