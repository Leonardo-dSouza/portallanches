// Fake nomeado do Prisma com as três tabelas da noite que report-rows.api.ts lê (pedidos, formas de
// pagamento, recebimentos de fiado), para testar a fonte do relatório e a gaveta do fechamento (Bloco 6).
import { Prisma, type PrismaClient } from '../generated/prisma/client.js';
import type { ReportPaymentMethodRow } from './report.api.js';

const decimal = (value: string): Prisma.Decimal => new Prisma.Decimal(value);

const method = (
  id: number,
  name: string,
  flags: Partial<ReportPaymentMethodRow> = {},
): ReportPaymentMethodRow => ({
  id,
  name,
  sortOrder: id,
  isCardTerminal: false,
  isCash: false,
  isFiado: false,
  isIfood: false,
  active: true,
  ...flags,
});

/** Dinheiro e Pix ativos, Cheque desativado (só recebeu um fiado), iFood fora da gaveta. */
export const NIGHT_METHODS: ReportPaymentMethodRow[] = [
  method(1, 'Dinheiro', { isCash: true }),
  method(2, 'Pix'),
  method(3, 'Cheque', { active: false }),
  method(4, 'iFood', { isIfood: true }),
];

const orderRow = (fields: Record<string, unknown>) => ({
  type: 'COUNTER',
  paymentMode: null,
  deliveryFee: null,
  discount: decimal('0'),
  paymentParts: [],
  ifoodCommissionPercent: null,
  canceledAt: null,
  cancelReason: null,
  ...fields,
});

/** Balcão no dinheiro, entrega dividida e um iFood cancelado. */
export const NIGHT_ORDERS = [
  orderRow({
    dayNumber: 1,
    amount: decimal('30'),
    discount: decimal('5.5'),
    paymentMethodId: 1,
  }),
  orderRow({
    dayNumber: 2,
    type: 'DELIVERY',
    amount: decimal('45.5'),
    paymentMethodId: 2,
    paymentMode: 'PIX',
    deliveryFee: decimal('5'),
    paymentParts: [
      { paymentMethodId: 1, paymentMode: null, amount: decimal('20') },
      { paymentMethodId: 2, paymentMode: 'PIX', amount: decimal('25.5') },
    ],
  }),
  orderRow({
    dayNumber: 3,
    type: 'IFOOD',
    amount: decimal('60'),
    paymentMethodId: 4,
    ifoodCommissionPercent: decimal('28'),
    canceledAt: new Date('2026-12-01T23:00:00Z'),
    cancelReason: 'cliente desistiu',
  }),
];

/** Fiado da Ana (pedido 4 da noite de 01/12) recebido no Cheque. */
export const NIGHT_FIADO_PAYMENTS = [
  {
    amount: decimal('20'),
    extra: decimal('1.5'),
    paymentMethodId: 3,
    paymentMode: null,
    order: {
      dayNumber: 4,
      customerName: 'Ana',
      closing: { businessDate: new Date('2026-12-01T00:00:00Z') },
    },
  },
];

export class FakePrismaForNightRows {
  readonly queries: { table: string; args: unknown }[] = [];

  readonly order = {
    findMany: async (args: unknown) => {
      this.queries.push({ table: 'order', args });
      return NIGHT_ORDERS;
    },
  };

  readonly paymentMethod = {
    findMany: async (args: unknown) => {
      this.queries.push({ table: 'paymentMethod', args });
      return NIGHT_METHODS;
    },
  };

  readonly fiadoPayment = {
    findMany: async (args: unknown) => {
      this.queries.push({ table: 'fiadoPayment', args });
      return NIGHT_FIADO_PAYMENTS;
    },
  };

  asClient(): PrismaClient {
    return this as unknown as PrismaClient;
  }
}
