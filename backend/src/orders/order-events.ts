import type { UserRole } from '../auth/session-user.js';
import type { OrderDiscount } from './order-discount.js';
import type { PaymentMode } from './order-input.js';
import type { OrderEntry } from './order-pricing.js';
import type { OrderStatus } from './order-status.js';
import { isSplitPayment, type PaymentPart } from './payment-parts.js';
import { removalLabels } from './removal-labels.js';

/** O pedido num instante, para o histórico: valor, forma e os itens em texto. */
export interface OrderSnapshot {
  amount: string;
  /** Null = "A pagar" (conta aberta). A tela põe o nome da forma. */
  paymentMethodId: number | null;
  paymentMode: PaymentMode | null;
  items: string;
  /** Partes do pagamento quando dividido (card 2, 2026-11-08); omitido quando uma forma só. */
  paymentParts?: PaymentPart[];
  /** A soma dos descontos e o motivo (2026-12-30); omitido sem desconto. */
  discount?: Pick<OrderDiscount, 'total' | 'reason'>;
}

/** Um recebimento de fiado no histórico do pedido (2026-10-25): quanto, como e em que noite. */
export interface FiadoPaymentSnapshot {
  paymentId: number;
  amount: string;
  extra: string;
  paymentMethodId: number;
  paymentMode: PaymentMode | null;
  /** A noite em que entrou na gaveta. */
  businessDate: string;
}

/** O que cada passo do histórico guarda (2026-10-15: "estamos mexendo com dinheiro"). */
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

/** Um passo a gravar junto com a mudança do pedido, na mesma transação. */
export interface OrderEventInput {
  userId: number;
  /** A trava do caixa foi liberada (senha do admin até 2026-11-15, código do gerente depois). */
  managerAuthorized: boolean;
  /** O admin dono do código que liberou; ausente ou null quando não passou pela trava. */
  managerUserId?: number | null;
  details: OrderEventDetails;
}

/**
 * Os campos da trava num passo do histórico, a partir de quem liberou (null = não precisou).
 *
 * @example managerFieldsOf(1) // { managerAuthorized: true, managerUserId: 1 }
 */
export function managerFieldsOf(
  managerUserId: number | null,
): Pick<OrderEventInput, 'managerAuthorized' | 'managerUserId'> {
  return { managerAuthorized: managerUserId !== null, managerUserId };
}

/** Um passo lido do histórico: o login compartilhado diz só o perfil (decisão de 2026-10-15). */
export interface OrderEventRecord {
  id: number;
  at: Date;
  userRole: UserRole;
  managerAuthorized: boolean;
  /** Nome do admin que liberou com o código; null nos passos antigos e nos sem trava. */
  managerName: string | null;
  details: OrderEventDetails;
}

/** O desconto próprio do item, para o histórico dizer de quem foi o brinde. */
function discountLabel({ lineDiscount }: OrderEntry): string[] {
  if (!lineDiscount) return [];
  if (lineDiscount.kind === 'GIFT') return ['brinde'];
  return [`desconto de R$ ${lineDiscount.amount.replace('.', ',')}`];
}

function entryText(entry: OrderEntry): string {
  const extras = [
    // O pão vem primeiro e sem "+", como na tela (2026-11-08).
    ...(entry.choice ? [entry.choice.productName] : []),
    ...entry.addons.map((addon) => `+${addon.quantity} ${addon.productName}`),
    ...removalLabels(entry.removals.map((removal) => removal.supplyName)),
    ...(entry.note ? [entry.note] : []),
    ...discountLabel(entry),
  ];
  const base = `${entry.quantity}× ${entry.productName}`;
  return extras.length > 0 ? `${base} (${extras.join(', ')})` : base;
}

/**
 * Os itens em uma linha, como o caixa lê: quantidade, nome e, entre parênteses, o pão,
 * adicionais, retiradas e observação.
 *
 * @example describeEntries(items) // '2× X Salada (+2 Add bacon, sem tomate), 1× Coca Cola 600ml'
 */
export function describeEntries(items: OrderEntry[]): string {
  return items.map(entryText).join(', ');
}

/**
 * O que o histórico guarda de um pedido (gravado ou prestes a gravar).
 *
 * @example snapshotOf(order).amount // '35.60'
 */
export function snapshotOf(order: {
  amount: string;
  paymentMethodId: number | null;
  paymentMode: PaymentMode | null;
  items: OrderEntry[];
  paymentParts?: PaymentPart[];
  discount?: OrderDiscount;
}): OrderSnapshot {
  // Só o dividido guarda as partes: os eventos de uma forma ficam como sempre foram.
  const parts = isSplitPayment(order)
    ? { paymentParts: order.paymentParts }
    : {};
  const { discount } = order;
  return {
    amount: order.amount,
    paymentMethodId: order.paymentMethodId,
    paymentMode: order.paymentMode,
    items: describeEntries(order.items),
    ...parts,
    ...(discount && {
      discount: { total: discount.total, reason: discount.reason },
    }),
  };
}

type SnapshotSource = Parameters<typeof snapshotOf>[0];

/**
 * Evento de criação do pedido, com o retrato do que foi lançado e, no desconto, quem liberou.
 *
 * @example createdOrderEvent(1, data).details.kind // 'CREATED'
 */
export function createdOrderEvent(
  userId: number,
  order: SnapshotSource,
  managerId: number | null = null,
): OrderEventInput {
  return {
    userId,
    ...(managerId === null
      ? { managerAuthorized: false }
      : managerFieldsOf(managerId)),
    details: { kind: 'CREATED', order: snapshotOf(order) },
  };
}

/** Edição do pedido: o antes, o depois e se a edição o devolveu para a chapa. */
export interface OrderEdit {
  before: SnapshotSource & { status: OrderStatus };
  after: SnapshotSource;
  /** Acrescentar item na noite ao vivo volta para Em preparo (card 8, 2026-11-08). */
  reverted: boolean;
}

/**
 * Histórico da edição: o EDITED e, quando volta para a chapa, o STATUS na mesma transação.
 *
 * @example editEventsOf(1, null, { before, after, reverted: true }).length // 2
 */
export function editEventsOf(
  userId: number,
  managerId: number | null,
  edit: OrderEdit,
): OrderEventInput[] {
  const edited: OrderEventInput = {
    userId,
    ...managerFieldsOf(managerId),
    details: {
      kind: 'EDITED',
      before: snapshotOf(edit.before),
      after: snapshotOf(edit.after),
    },
  };
  if (!edit.reverted) return [edited];
  return [edited, statusEvent(userId, edit.before.status, 'PREPARING')];
}

/**
 * Passo de status do pedido no histórico (pela lista do caixa ou pela volta para a chapa).
 *
 * @example statusEvent(1, 'PREPARING', 'OUT_FOR_DELIVERY').details.kind // 'STATUS'
 */
export function statusEvent(
  userId: number,
  from: OrderStatus,
  to: OrderStatus,
): OrderEventInput {
  return {
    userId,
    managerAuthorized: false,
    details: { kind: 'STATUS', from, to },
  };
}
