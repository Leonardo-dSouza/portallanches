// Os totais da comanda com desconto (card 23, 2026-12-30): primeiro o de cada item, depois o do
// pedido todo sobre o que sobrou, como o `order-discount` da API.
import {
  centsToMoney,
  formatMoney,
  moneyToCents,
  toApiMoney,
} from '../api/money';
import type { OrderItem, PaymentMethod } from '../api/types';
import {
  draftDiscountCents,
  isRefusedDiscount,
  type DiscountedBase,
  type DraftDiscount,
} from './draft-discount';
import type { OrderFormValues } from './order-form-values';
import { linesOfOrder, previewTotalCents, type DraftLine } from './order-lines';

/** O desconto do pedido todo na comanda aberta, o motivo e a liberação do gerente. */
export interface FormDiscount {
  /** O dado no pedido todo; os dos itens ficam nas linhas. */
  order: DraftDiscount | null;
  reason: string;
  /** Vale para todos os descontos desta comanda; null = ainda não liberado. */
  releaseId: string | null;
  /** O pedido salvo já tinha desconto: o corpo diz `null` onde ele saiu. */
  saved: boolean;
}

export const NO_DISCOUNT: FormDiscount = {
  order: null,
  reason: '',
  releaseId: null,
  saved: false,
};

/** Os valores do pé da comanda, em centavos. */
export interface DraftTotals {
  /** Os itens pelo preço normal, com o pão e os adicionais. */
  itemsCents: number;
  discountCents: number;
  feeCents: number;
  totalCents: number;
}

type PricedValues = Pick<OrderFormValues, 'type' | 'fee' | 'discount'>;

/** O item como alvo do desconto: a linha inteira, com o pão e os adicionais. */
export const lineBase = (line: DraftLine): DiscountedBase => ({
  gross: previewTotalCents([line], ''),
  size: line.quantity,
  fee: 0,
});

/**
 * Quanto a linha tem de desconto próprio, em centavos.
 *
 * @example lineDiscountCents(acaiDeBrinde) // 2200
 */
export const lineDiscountCents = (line: DraftLine): number =>
  draftDiscountCents(line.discount, lineBase(line));

/** O que os itens somam já sem o desconto de cada um: a base do desconto do pedido todo. */
const netCents = (lines: DraftLine[]): number =>
  lines.reduce(
    (sum, line) => sum + lineBase(line).gross - lineDiscountCents(line),
    0,
  );

function feeCentsOf({ type, fee }: PricedValues): number {
  return type === 'DELIVERY' ? moneyToCents(toApiMoney(fee) ?? '0.00') : 0;
}

function orderBase(values: PricedValues, lines: DraftLine[]): DiscountedBase {
  const gross = netCents(lines);
  return { gross, size: gross, fee: feeCentsOf(values) };
}

/**
 * Itens, desconto, taxa e total da comanda agora.
 *
 * @example draftTotals(values, [seisHeinekenACusto]).discountCents // 3906
 */
export function draftTotals(
  values: PricedValues,
  lines: DraftLine[],
): DraftTotals {
  const itemsCents = previewTotalCents(lines, '');
  const base = orderBase(values, lines);
  const net =
    base.gross - draftDiscountCents(values.discount?.order ?? null, base);
  return {
    itemsCents,
    discountCents: itemsCents - net,
    feeCents: base.fee,
    totalCents: net + base.fee,
  };
}

const refusedText = (name: string, base: DiscountedBase) =>
  `O desconto em ${name} não diminui mais o preço (${formatMoney(centsToMoney(base.gross + base.fee))}): abra Desconto e troque ou tire`;

/**
 * O desconto escolhido que a comanda de agora não aceita mais; null = tudo certo.
 *
 * @example discountProblem(fecharPor50, linhasDe40Reais) // 'O desconto em o pedido todo não diminui…'
 */
export function discountProblem(
  values: PricedValues,
  lines: DraftLine[],
): string | null {
  const line = lines.find((l) => isRefusedDiscount(l.discount, lineBase(l)));
  if (line) return refusedText(`"${line.name}"`, lineBase(line));
  const base = orderBase(values, lines);
  if (!isRefusedDiscount(values.discount?.order, base)) return null;
  return refusedText('todo o pedido', base);
}

/** O desconto que o pedido salvo tinha no total, congelado sobre o que os itens somavam. */
export function savedOrderDiscount(order: {
  items: OrderItem[];
  discount?: {
    own: { kind: DraftDiscount['kind']; amount: string } | null;
    reason: string | null;
  };
}): FormDiscount | undefined {
  if (!order.discount) return undefined;
  const { own, reason } = order.discount;
  const base = netCents(linesOfOrder(order.items));
  return {
    ...NO_DISCOUNT,
    order: own && { from: 'saved', ...own, base },
    reason: reason ?? '',
    saved: true,
  };
}

/** Tudo por R$ 0,00 (só brinde): não há o que receber. */
export function isFreeOrder(values: PricedValues, lines: DraftLine[]): boolean {
  const { totalCents, discountCents } = draftTotals(values, lines);
  return discountCents > 0 && totalCents === 0;
}

/**
 * O pedido de R$ 0,00 vai em Dinheiro com valor zero (decisão do usuário, 2026-12-30): sem forma
 * ele ficaria "A pagar" para sempre. A forma digitada continua guardada, se o brinde sair.
 *
 * @example withFreePayment(values, [acaiDeBrinde], methods).paymentMethodId // '1'
 */
export function withFreePayment(
  values: OrderFormValues,
  lines: DraftLine[],
  methods: PaymentMethod[],
): OrderFormValues {
  const cash = methods.find((method) => method.isCash && method.active);
  if (!cash || values.type === 'IFOOD' || !isFreeOrder(values, lines))
    return values;
  return {
    ...values,
    paymentMethodId: String(cash.id),
    paymentMode: '',
    changeFor: '',
    splitParts: [],
    fiadoDueDate: '',
    prepaid: false,
  };
}
