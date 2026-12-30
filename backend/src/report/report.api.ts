// Contrato público do relatório (Bloco 6 da refatoração, 2026-12-14): o que outro módulo pode ler daqui.
// As fontes Prisma (REPORT_SOURCE, PERIOD_REPORT_SOURCE) ficam internas; a análise injeta só os dois
// leitores estreitos abaixo, que o ReportModule liga a elas.
import type { OrderType, PaymentMode } from '../orders/order-input.js';

export interface ReportPaymentPartRow {
  paymentMethodId: number;
  paymentMode: PaymentMode | null;
  amount: string;
}

export interface ReportOrderRow {
  amount: string;
  /** Nulos apenas em pedidos importados da planilha histórica. IFOOD (2026-11-23) fica à parte. */
  type: OrderType | null;
  paymentMethodId: number | null;
  paymentMode: PaymentMode | null;
  deliveryFee: string | null;
  /** Partes do pagamento quando dividido (card 2, 2026-11-08); vazio sem divisão. */
  paymentParts?: ReportPaymentPartRow[];
  /** Soma dos descontos do pedido (2026-12-30), já fora do `amount`; ausente = nenhum. */
  discount?: string;
  /** Comissão do iFood copiada no pedido IFOOD (2026-11-23); ausente/null nos outros. */
  ifoodCommissionPercent?: string | null;
  /**
   * Cancelado (2026-10-15): fora dos totais, contado à parte com o número do dia e o motivo
   * (2026-10-27). Ausente = não cancelado (as leituras de período e da Análise já filtram no banco).
   */
  canceled?: { dayNumber: number; reason: string | null };
}

export interface ReportPaymentMethodRow {
  id: number;
  name: string;
  sortOrder: number;
  isCardTerminal: boolean;
  isCash: boolean;
  /** Fiado (2026-10-25): o pedido nesta forma fica fora do faturamento até ser pago. */
  isFiado: boolean;
  /** iFood (2026-11-23): paga no app, nunca entra na gaveta. */
  isIfood: boolean;
  active: boolean;
}

/** Recebimento de fiado (não estornado): entra no faturamento da noite dele (2026-11-01). */
export interface ReportFiadoPaymentRow {
  amount: string;
  /** Adicional (juros): soma na forma e no faturamento. */
  extra: string;
  paymentMethodId: number;
  paymentMode: PaymentMode | null;
}

/** O recebimento com quem pagou, para o quadro da noite (2026-11-01). */
export interface ReportFiadoReceiptRow extends ReportFiadoPaymentRow {
  orderDayNumber: number;
  /** A noite do pedido pago. */
  orderBusinessDate: string;
  customerName: string | null;
}

export interface ClosingOrderRow extends ReportOrderRow {
  closingId: number;
}

/** Recebimento de fiado com a noite em que entrou (2026-11-01). */
export interface ClosingFiadoPaymentRow extends ReportFiadoPaymentRow {
  closingId: number;
}

export const PERIOD_SALES_READER = Symbol('PERIOD_SALES_READER');

/** Pedidos e recebimentos de fiado de vários fechamentos numa consulta só (a análise soma por dia e forma). */
export interface PeriodSalesReader {
  listOrders(closingIds: number[]): Promise<ClosingOrderRow[]>;
  /** Só os não estornados. */
  listFiadoPayments(closingIds: number[]): Promise<ClosingFiadoPaymentRow[]>;
}

export const PAYMENT_METHODS_READER = Symbol('PAYMENT_METHODS_READER');

/** Formas de pagamento com as marcas que separam gaveta, maquininha, fiado e iFood. */
export interface PaymentMethodsReader {
  listPaymentMethods(): Promise<ReportPaymentMethodRow[]>;
}
