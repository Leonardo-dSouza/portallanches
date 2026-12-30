import type { OrderStatus, PaymentMode, PaymentPart, UserRole } from './types';

/** O pedido num instante, como o histórico guarda (espelha `OrderSnapshot` do backend). */
export interface OrderSnapshot {
  amount: string;
  /** Null = "A pagar". */
  paymentMethodId: number | null;
  paymentMode: PaymentMode | null;
  /** Os itens em uma linha ("2× X Salada (+2 Add bacon), 1× Coca Cola 600ml"). */
  items: string;
  /** Partes do pagamento dividido (card 2, 2026-11-08; ausente em eventos antigos). */
  paymentParts?: PaymentPart[];
  /** Descontos do pedido (card 23, 2026-12-30); ausente = nenhum. */
  discount?: { total: string; reason: string | null };
}

/** Um recebimento de fiado no histórico (2026-10-25): quanto, como e em que noite entrou. */
export interface FiadoPaymentSnapshot {
  paymentId: number;
  amount: string;
  extra: string;
  paymentMethodId: number;
  paymentMode: PaymentMode | null;
  businessDate: string;
}

export type OrderEventDetails =
  | { kind: 'CREATED'; order: OrderSnapshot }
  | { kind: 'EDITED'; before: OrderSnapshot; after: OrderSnapshot }
  | { kind: 'STATUS'; from: OrderStatus; to: OrderStatus }
  | { kind: 'CANCELED'; reason: string }
  | { kind: 'RESTORED' }
  | { kind: 'FIADO_PAYMENT'; payment: FiadoPaymentSnapshot }
  | {
      kind: 'FIADO_PAYMENT_CANCELED';
      payment: FiadoPaymentSnapshot;
      reason: string;
    }
  | { kind: 'FIADO_DUE_DATE'; from: string | null; to: string | null };

/** Um passo do histórico do pedido (2026-10-15): o login é compartilhado, então só o perfil. */
export interface OrderEvent {
  id: number;
  /** ISO. */
  at: string;
  userRole: UserRole;
  /** O código do gerente liberou o passo no PC do caixa. */
  managerAuthorized: boolean;
  /** Nome do admin que liberou; null nos passos antigos e nos sem trava. */
  managerName: string | null;
  details: OrderEventDetails;
}
