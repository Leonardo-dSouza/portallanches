import { Inject, Injectable } from '@nestjs/common';
import { PrismaClient } from '../generated/prisma/client.js';
import {
  lastPaidNights,
  paidByOrder,
  toEntries,
} from '../orders/order-rows.api.js';
import { DATABASE_CLIENT } from '../prisma/prisma.service.js';
import {
  listFiadoReceiptRows,
  listOrderRows,
  listPaymentMethodRows,
} from './report-rows.api.js';
import {
  consumptionCost,
  type ConsumptionCost,
} from '../staff-consumption/consumption-cost.js';
import type {
  ReportClosingCountRow,
  ReportFiadoSoldRow,
  ReportSource,
} from './report-source.js';
import type {
  ReportFiadoReceiptRow,
  ReportOrderRow,
  ReportPaymentMethodRow,
} from './report.api.js';

@Injectable()
export class PrismaReportSource implements ReportSource {
  constructor(@Inject(DATABASE_CLIENT) private readonly prisma: PrismaClient) {}

  listOrders(closingId: number): Promise<ReportOrderRow[]> {
    return listOrderRows(this.prisma, closingId);
  }

  async listExpenseAmounts(closingId: number): Promise<string[]> {
    // Cancelados (2026-11-08) saem de todas as somas.
    const rows = await this.prisma.expense.findMany({
      where: { closingId, canceledAt: null },
      select: { amount: true },
    });
    return rows.map((row) => row.amount.toFixed(2));
  }

  async listStaffConsumptionCosts(
    closingId: number,
  ): Promise<ConsumptionCost[]> {
    const rows = await this.prisma.staffConsumption.findMany({
      where: { closingId },
      include: { items: { orderBy: { id: 'asc' } } },
    });
    return rows.map((row) => consumptionCost(toEntries(row.items)));
  }

  listPaymentMethods(): Promise<ReportPaymentMethodRow[]> {
    return listPaymentMethodRows(this.prisma);
  }

  async listClosingCounts(closingId: number): Promise<ReportClosingCountRow[]> {
    const rows = await this.prisma.closingCount.findMany({
      where: { closingId },
      select: { paymentMethodId: true, amount: true },
      orderBy: { id: 'asc' },
    });
    return rows.map((r) => ({
      paymentMethodId: r.paymentMethodId,
      amount: r.amount.toFixed(2),
    }));
  }

  async findCountedBy(closingId: number): Promise<string | null> {
    const row = await this.prisma.dailyClosing.findUnique({
      where: { id: closingId },
      select: { countedBy: { select: { name: true } } },
    });
    return row?.countedBy?.name ?? null;
  }

  listFiadoPayments(closingId: number): Promise<ReportFiadoReceiptRow[]> {
    return listFiadoReceiptRows(this.prisma, closingId);
  }

  async listFiadoSold(closingId: number): Promise<ReportFiadoSoldRow[]> {
    const rows = await this.prisma.order.findMany({
      where: {
        closingId,
        canceledAt: null,
        paymentMethod: { isFiado: true },
      },
      orderBy: { dayNumber: 'asc' },
    });
    const ids = rows.map((row) => row.id);
    const [paid, lastNights] = await Promise.all([
      paidByOrder(this.prisma, ids),
      lastPaidNights(this.prisma, ids),
    ]);
    return rows.map((row) => ({
      dayNumber: row.dayNumber,
      customerName: row.customerName,
      amount: row.amount.toFixed(2),
      paid: paid.get(row.id) ?? '0.00',
      lastPaidOn: lastNights.get(row.id) ?? null,
    }));
  }
}
