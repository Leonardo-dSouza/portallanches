import { Inject, Injectable } from '@nestjs/common';
import type { SessionUser } from '../auth/session-user.js';
import { DEFAULT_BUSINESS_TIMEZONE } from '../closing/business-date.js';
import {
  CLOSING_LOOKUP,
  type ClosingLookup,
} from '../closing/closing-lookup.js';
import type { ClosingRecord } from '../closing/closing-repository.js';
import { isLiveNight } from '../closing/live-night.js';
import { BUSINESS_TIMEZONE, CLOCK, type Clock } from '../common/clock.js';
import {
  SETTINGS_READER,
  type SettingsReader,
} from '../settings/app-settings.service.js';
import { fiadoNight } from './fiado-report.js';
import {
  buildClosingReport,
  type ClosingReport,
  type ReportInput,
} from './report-builder.js';
import {
  REPORT_SOURCE,
  type ReportFiadoReceiptRow,
  type ReportFiadoSoldRow,
  type ReportSource,
} from './report-source.js';

type NightSales = Pick<
  ReportInput,
  'orders' | 'expenseAmounts' | 'paymentMethods' | 'staffConsumptionCosts'
>;
type NightDrawer = Pick<
  ReportInput,
  'closingCounts' | 'countedBy' | 'cashTolerance'
>;
interface NightFiado {
  payments: ReportFiadoReceiptRow[];
  sold: ReportFiadoSoldRow[];
}

@Injectable()
export class ReportService {
  constructor(
    @Inject(REPORT_SOURCE) private readonly source: ReportSource,
    @Inject(CLOSING_LOOKUP) private readonly closings: ClosingLookup,
    @Inject(SETTINGS_READER) private readonly settings: SettingsReader,
    @Inject(CLOCK) private readonly clock: Clock = () => new Date(),
    @Inject(BUSINESS_TIMEZONE)
    private readonly timeZone: string = DEFAULT_BUSINESS_TIMEZONE,
  ) {}

  /**
   * Relatório do fechamento da data escolhida, padrão hoje (totais por forma de pagamento, motoboy,
   * gastos, consumo interno e o recebido de fiado).
   *
   * @example const report = await service.forSelected(user);
   */
  async forSelected(
    user: SessionUser,
    rawDate?: string,
  ): Promise<ClosingReport> {
    return this.build(await this.closings.getFor(user, rawDate));
  }

  async forDate(rawDate: string): Promise<ClosingReport> {
    return this.build(await this.closings.getByDate(rawDate));
  }

  private async build(closing: ClosingRecord): Promise<ClosingReport> {
    const sales = await this.loadSales(closing.id);
    const fiado = await this.loadFiado(closing.id);
    const drawer = await this.loadDrawer(closing);
    const live = isLiveNight(closing.businessDate, this.clock(), this.timeZone);
    const report = buildClosingReport({
      closing,
      ...sales,
      fiadoPayments: fiado.payments,
      isLive: closing.status === 'OPEN' && live,
      ...drawer,
      countRequired: live,
    });
    return {
      ...report,
      ...fiadoNight(fiado.payments, fiado.sold, sales.paymentMethods),
    };
  }

  private async loadSales(closingId: number): Promise<NightSales> {
    const [orders, expenseAmounts, paymentMethods, staffConsumptionCosts] =
      await Promise.all([
        this.source.listOrders(closingId),
        this.source.listExpenseAmounts(closingId),
        this.source.listPaymentMethods(),
        this.source.listStaffConsumptionCosts(closingId),
      ]);
    return { orders, expenseAmounts, paymentMethods, staffConsumptionCosts };
  }

  /** O recebido de fiado da noite (2026-10-25) e os fiados vendidos nela (2026-11-01). */
  private async loadFiado(closingId: number): Promise<NightFiado> {
    const [payments, sold] = await Promise.all([
      this.source.listFiadoPayments(closingId),
      this.source.listFiadoSold(closingId),
    ]);
    return { payments, sold };
  }

  /** Contagens da gaveta, quem contou e a tolerância das configurações. */
  private async loadDrawer(closing: ClosingRecord): Promise<NightDrawer> {
    const [closingCounts, countedBy, appSettings] = await Promise.all([
      this.source.listClosingCounts(closing.id),
      closing.countedAt
        ? this.source.findCountedBy(closing.id)
        : Promise.resolve(null),
      this.settings.read(),
    ]);
    const cashTolerance = appSettings.drawerCashTolerance;
    return { closingCounts, countedBy, cashTolerance };
  }
}
