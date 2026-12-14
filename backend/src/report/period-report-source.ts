import type { PeriodSalesReader } from './report.api.js';

export const PERIOD_REPORT_SOURCE = Symbol('PERIOD_REPORT_SOURCE');

export interface ClosingExpenseRow {
  closingId: number;
  amount: string;
}

/** Leituras em lote (uma consulta para todos os dias do período); implementado sobre o Prisma. */
export interface PeriodReportSource extends PeriodSalesReader {
  listExpenses(closingIds: number[]): Promise<ClosingExpenseRow[]>;
}
