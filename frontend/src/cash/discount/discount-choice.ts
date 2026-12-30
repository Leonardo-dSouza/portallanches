// O que a janela de desconto mostra e calcula antes de aplicar (card 23, 2026-12-30).
import { centsToMoney, formatMoney, toApiMoney } from '../../api/money';
import type { DiscountKind, ProductCost } from '../../api/types';
import { formatDayMonth } from '../../purchases/invoice-format';
import { isRefusedDiscount, type DraftDiscount } from '../draft-discount';
import { mergeIdenticalLines, setLineDiscount } from '../line-merge';
import {
  draftTotals,
  lineBase,
  lineDiscountCents,
  NO_DISCOUNT,
  type DraftTotals,
} from '../order-discount-totals';
import type { OrderFormValues } from '../order-form-values';
import type { DraftLine } from '../order-lines';
import type { DiscountTargetId } from './use-discount-window';

/** Uma linha da lista "Desconto em". */
export interface DiscountTarget {
  id: DiscountTargetId;
  name: string;
  /** Pelo preço normal; no pedido todo, o que sobrou depois do desconto dos itens. */
  grossCents: number;
  /** O desconto que já está nele, em centavos (0 = nenhum). */
  discountCents: number;
  discount: DraftDiscount | null;
}

type Values = Pick<OrderFormValues, 'type' | 'fee' | 'discount'>;

function lineTarget(line: DraftLine): DiscountTarget {
  return {
    id: line.id,
    name: `${line.quantity}× ${line.name}`,
    grossCents: lineBase(line).gross,
    discountCents: lineDiscountCents(line),
    discount: line.discount ?? null,
  };
}

/**
 * Os alvos da janela: o pedido todo e cada item, com as linhas iguais já juntas (6 cliques em
 * Heineken são um alvo só).
 *
 * @example discountTargets(values, lines).map((t) => t.name) // ['Pedido todo', '6× Heineken']
 */
export function discountTargets(
  values: Values,
  lines: DraftLine[],
): DiscountTarget[] {
  const items = mergeIdenticalLines(lines).map(lineTarget);
  const fromItems = items.reduce((sum, item) => sum + item.discountCents, 0);
  const totals = draftTotals(values, lines);
  const order: DiscountTarget = {
    id: 'order',
    name: 'Pedido todo',
    grossCents: totals.itemsCents - fromItems,
    discountCents: totals.discountCents - fromItems,
    discount: values.discount?.order ?? null,
  };
  return [order, ...items];
}

/** O que foi digitado na janela: pronto para aplicar, com problema ou ainda incompleto. */
export type TypedChoice =
  | { status: 'ready'; discount: DraftDiscount }
  | { status: 'problem'; message: string }
  | { status: 'empty' };

const MAX_PERCENT = 100;

function valueProblem(kind: DiscountKind, text: string): string | null {
  const value = toApiMoney(text);
  if (value === null || Number(value) === 0)
    return `Valor inválido "${text}": digite só números maiores que zero (ex.: 5,49)`;
  if (kind === 'PERCENT' && Number(value) > MAX_PERCENT)
    return `Porcentagem inválida "${text}": digite até 100`;
  return null;
}

/**
 * A escolha da janela como desconto da comanda.
 *
 * @example typedChoice('PERCENT', '10') // { status: 'ready', discount: { from: 'typed', kind: 'PERCENT', value: '10.00' } }
 */
export function typedChoice(
  kind: DiscountKind | null,
  text: string,
): TypedChoice {
  if (kind === 'GIFT')
    return { status: 'ready', discount: { from: 'typed', kind, value: null } };
  if (!kind || !text.trim()) return { status: 'empty' };
  const message = valueProblem(kind, text);
  if (message) return { status: 'problem', message };
  const value = toApiMoney(text);
  return { status: 'ready', discount: { from: 'typed', kind, value } };
}

/** A comanda como ficaria com o desconto no alvo. */
export interface DiscountPreview {
  target: DiscountTarget;
  totals: DraftTotals;
  /** Por que não dá para aplicar; null = pode. */
  problem: string | null;
}

function withDiscount(
  values: Values,
  lines: DraftLine[],
  target: DiscountTargetId,
  discount: DraftDiscount | null,
): { values: Values; lines: DraftLine[] } {
  if (target !== 'order')
    return { values, lines: setLineDiscount(lines, target, discount) };
  const order = { ...(values.discount ?? NO_DISCOUNT), order: discount };
  return { values: { ...values, discount: order }, lines };
}

/** O preço que o desconto teria de baixar: com a taxa, no "Fechar por" do pedido. */
function refusal(
  target: DiscountTarget,
  discount: DraftDiscount,
  size: number,
  feeCents: number,
): string | null {
  const fee = target.id === 'order' ? feeCents : 0;
  const base = { gross: target.grossCents, size, fee };
  if (!isRefusedDiscount(discount, base)) return null;
  const normal = formatMoney(centsToMoney(target.grossCents + fee));
  return `Isso não é um desconto: o valor sem ele é ${normal}`;
}

const sizeOf = (target: DiscountTarget, lines: DraftLine[]): number =>
  mergeIdenticalLines(lines).find((line) => line.id === target.id)?.quantity ??
  target.grossCents;

/**
 * O antes e depois da janela, com o desconto ainda não aplicado (ou o que já está no alvo).
 *
 * @example previewDiscount(values, lines, target, aCusto).totals.totalCents // 3294
 */
export function previewDiscount(
  values: Values,
  lines: DraftLine[],
  target: DiscountTarget,
  discount: DraftDiscount | null,
): DiscountPreview {
  const next = withDiscount(values, lines, target.id, discount);
  const totals = draftTotals(next.values, next.lines);
  const changed = discountTargets(next.values, next.lines).find(
    ({ id }) => id === target.id,
  );
  const size = sizeOf(target, lines);
  const problem = discount && refusal(target, discount, size, totals.feeCents);
  return { target: changed ?? target, totals, problem };
}

/**
 * De onde veio o preço de custo, embaixo do campo.
 *
 * @example costHint({ productId: 61, unitCost: '5.49', purchasedAt: '2026-09-18T14:00:00.000Z' }) // 'Último valor pago: R$ 5,49 na compra de 18/09'
 */
export function costHint(cost: ProductCost | undefined): string {
  if (!cost) return 'Sem compra registrada: digite o preço por unidade';
  const day = formatDayMonth(cost.purchasedAt);
  return `Último valor pago: ${formatMoney(cost.unitCost)} na compra de ${day}`;
}
