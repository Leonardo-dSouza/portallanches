import { Inject, Injectable } from '@nestjs/common';
import {
  DEFAULT_BUSINESS_TIMEZONE,
  parseDateRange,
  parseWeekdayFilter,
  weekdayOf,
} from '../closing/business-date.js';
import {
  CLOSING_RANGE_LOOKUP,
  type ClosingRangeLookup,
} from '../closing/closing-lookup.js';
import { isLiveNight } from '../closing/live-night.js';
import { BUSINESS_TIMEZONE, CLOCK, type Clock } from '../common/clock.js';
import {
  PERIOD_REPORT_SOURCE,
  type PeriodReportSource,
} from './period-report-source.js';
import {
  buildPeriodReport,
  type PeriodInput,
  type PeriodReport,
} from './period-report.js';
import { REPORT_SOURCE, type ReportSource } from './report-source.js';

type PeriodRows = Pick<
  PeriodInput,
  'orders' | 'expenses' | 'fiadoPayments' | 'paymentMethods'
>;

@Injectable()
export class PeriodReportService {
  constructor(
    @Inject(PERIOD_REPORT_SOURCE) private readonly source: PeriodReportSource,
    @Inject(REPORT_SOURCE)
    private readonly methods: Pick<ReportSource, 'listPaymentMethods'>,
    @Inject(CLOSING_RANGE_LOOKUP) private readonly closings: ClosingRangeLookup,
    @Inject(CLOCK) private readonly clock: Clock = () => new Date(),
    @Inject(BUSINESS_TIMEZONE)
    private readonly timeZone: string = DEFAULT_BUSINESS_TIMEZONE,
  ) {}

  /**
   * Relatório somado de `from` a `to` (inclusivo, máx. 366 dias). Com `weekday` (0 = domingo),
   * só os dias desse dia da semana entram, inclusive nos totais (ex.: todas as quintas do mês).
   *
   * @example await service.forRange('2026-09-01', '2026-09-30', '4');
   */
  async forRange(
    rawFrom: string | undefined,
    rawTo: string | undefined,
    rawWeekday?: string,
  ): Promise<PeriodReport> {
    const { from, to } = parseDateRange(rawFrom, rawTo);
    const weekday = parseWeekdayFilter(rawWeekday);
    const closings = await this.closingsOn(from, to, weekday);
    const rows = await this.loadRows(closings.map((closing) => closing.id));
    return buildPeriodReport({
      from,
      to,
      closings,
      ...rows,
      isLiveNight: (businessDate) =>
        isLiveNight(businessDate, this.clock(), this.timeZone),
    });
  }

  /** Fechamentos do intervalo; com `weekday`, só os desse dia da semana. */
  private async closingsOn(
    from: string,
    to: string,
    weekday: number | null,
  ): Promise<PeriodInput['closings']> {
    const inRange = await this.closings.listBetween(from, to);
    if (weekday === null) return inRange;
    return inRange.filter((c) => weekdayOf(c.businessDate) === weekday);
  }

  private async loadRows(ids: number[]): Promise<PeriodRows> {
    const [orders, expenses, fiadoPayments, paymentMethods] = await Promise.all(
      [
        this.source.listOrders(ids),
        this.source.listExpenses(ids),
        this.source.listFiadoPayments(ids),
        this.methods.listPaymentMethods(),
      ],
    );
    return { orders, expenses, fiadoPayments, paymentMethods };
  }
}
