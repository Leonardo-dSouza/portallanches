import { Inject, Injectable } from '@nestjs/common';
import { Prisma, PrismaClient } from '../generated/prisma/client.js';
import {
  paidByOrder,
  toEntries,
  PAYMENT_PARTS_IN_ORDER,
  toPaymentPart,
} from '../orders/order-rows.api.js';
import { DATABASE_CLIENT } from '../prisma/prisma.service.js';
import type {
  AnalyticsExpenseRow,
  AnalyticsFiadoBalanceRow,
  AnalyticsOrderRow,
  AnalyticsSource,
  AnalyticsStaffConsumptionRow,
  CategoryOrderRow,
} from './analytics-source.js';

const ORDER_SELECT = {
  closingId: true,
  amount: true,
  discount: true,
  type: true,
  paymentMethodId: true,
  paymentMode: true,
  deliveryFee: true,
  customerId: true,
  customerName: true,
  deliveryZone: { select: { neighborhood: true } },
  paymentParts: {
    select: { paymentMethodId: true, paymentMode: true, amount: true },
    ...PAYMENT_PARTS_IN_ORDER,
  },
  items: {
    select: {
      productId: true,
      productName: true,
      menuNumber: true,
      categoryName: true,
      quantity: true,
      unitPrice: true,
      discount: true,
    },
  },
} as const satisfies Prisma.OrderSelect;

type OrderRow = Prisma.OrderGetPayload<{ select: typeof ORDER_SELECT }>;

const toAnalyticsOrder = (row: OrderRow): AnalyticsOrderRow => ({
  closingId: row.closingId,
  amount: row.amount.toFixed(2),
  discount: row.discount.toFixed(2),
  type: row.type,
  paymentMethodId: row.paymentMethodId,
  paymentMode: row.paymentMode,
  deliveryFee: row.deliveryFee?.toFixed(2) ?? null,
  paymentParts: row.paymentParts.map(toPaymentPart),
  neighborhood: row.deliveryZone?.neighborhood ?? null,
  customerId: row.customerId,
  customerName: row.customerName,
  items: row.items.map((item) => ({
    ...item,
    unitPrice: item.unitPrice.toFixed(2),
    discount: item.discount.toFixed(2),
  })),
});

@Injectable()
export class PrismaAnalyticsSource implements AnalyticsSource {
  constructor(@Inject(DATABASE_CLIENT) private readonly prisma: PrismaClient) {}

  async listOrders(closingIds: number[]): Promise<AnalyticsOrderRow[]> {
    // Cancelados (2026-10-15) não contam em nenhum bloco da Análise.
    const rows = await this.prisma.order.findMany({
      where: { closingId: { in: closingIds }, canceledAt: null },
      select: ORDER_SELECT,
    });
    return rows.map(toAnalyticsOrder);
  }

  async listFiadoBalances(
    closingIds: number[],
  ): Promise<AnalyticsFiadoBalanceRow[]> {
    const rows = await this.prisma.order.findMany({
      where: {
        closingId: { in: closingIds },
        canceledAt: null,
        paymentMethod: { isFiado: true },
      },
      select: { id: true, amount: true },
    });
    const paid = await paidByOrder(
      this.prisma,
      rows.map((row) => row.id),
    );
    return rows.map((row) => ({
      amount: row.amount.toFixed(2),
      paid: paid.get(row.id) ?? '0.00',
    }));
  }

  async listStaffConsumptions(
    closingIds: number[],
  ): Promise<AnalyticsStaffConsumptionRow[]> {
    const rows = await this.prisma.staffConsumption.findMany({
      where: { closingId: { in: closingIds } },
      orderBy: { id: 'asc' },
      include: { items: { orderBy: { id: 'asc' } } },
    });
    return rows.map((row) => ({
      consumerName: row.consumerName,
      consumerKey: row.consumerKey,
      items: toEntries(row.items),
    }));
  }

  async listExpenses(closingIds: number[]): Promise<AnalyticsExpenseRow[]> {
    // Cancelados (2026-11-08) saem dos totais, como no relatório do período.
    const rows = await this.prisma.expense.findMany({
      where: { closingId: { in: closingIds }, canceledAt: null },
      select: {
        amount: true,
        expenseType: { select: { id: true, name: true } },
      },
    });
    return rows.map((row) => ({
      typeId: row.expenseType.id,
      typeName: row.expenseType.name,
      amount: row.amount.toFixed(2),
    }));
  }

  listCategoryOrder(): Promise<CategoryOrderRow[]> {
    return this.prisma.productCategory.findMany({
      select: { name: true, sortOrder: true },
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
    });
  }
}
