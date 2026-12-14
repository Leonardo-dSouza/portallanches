import type {
  PaymentMethodsReader,
  ReportFiadoReceiptRow,
  ReportOrderRow,
} from './report.api.js';
import type { ConsumptionCost } from '../staff-consumption/consumption-cost.js';

export const REPORT_SOURCE = Symbol('REPORT_SOURCE');

/** Linha de contagem gravada na conferência da gaveta (2026-11-12). */
export interface ReportClosingCountRow {
  paymentMethodId: number;
  amount: string;
}

/** Fiado vendido na noite, com o que já foi pago em qualquer noite (2026-11-01). */
export interface ReportFiadoSoldRow {
  dayNumber: number;
  customerName: string | null;
  amount: string;
  /** Soma dos recebimentos não estornados. */
  paid: string;
  /** Última noite com recebimento não estornado; null sem nenhum. */
  lastPaidOn: string | null;
}

/** Leituras que o relatório precisa; implementado sobre o Prisma. */
export interface ReportSource extends PaymentMethodsReader {
  listOrders(closingId: number): Promise<ReportOrderRow[]>;
  listExpenseAmounts(closingId: number): Promise<string[]>;
  /** Custo (CMV da época) de cada consumo interno do dia. */
  listStaffConsumptionCosts(closingId: number): Promise<ConsumptionCost[]>;
  /** Recebimentos de fiado não estornados da noite, com quem pagou. */
  listFiadoPayments(closingId: number): Promise<ReportFiadoReceiptRow[]>;
  /** Fiados não cancelados vendidos na noite, na ordem do número do dia. */
  listFiadoSold(closingId: number): Promise<ReportFiadoSoldRow[]>;
  /** Contagens da gaveta registradas no fechamento da noite (2026-11-12). */
  listClosingCounts(closingId: number): Promise<ReportClosingCountRow[]>;
  /** Nome de quem realizou a contagem no fechamento (2026-11-12). */
  findCountedBy(closingId: number): Promise<string | null>;
}
