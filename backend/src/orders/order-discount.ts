// A conta do desconto (card 23, 2026-12-30): primeiro o de cada item, depois o do pedido todo sobre
// o que sobrou. Função pura, em centavos inteiros; a taxa de entrega nunca entra.
import { formatCents, toCents } from '../common/money.js';
import {
  discountCents,
  spreadCents,
  type DiscountChoice,
} from './discount-math.js';
import {
  keptCents,
  savedDiscountsFor,
  type SavedLineDiscount,
} from './kept-discounts.js';
import { entryLines } from './order-item-tree.js';
import type { GivenDiscount, OrderEntry, OrderLine } from './order-pricing.js';

/** O que o corpo pede: ausente mantém o salvo, null tira, a escolha troca. */
export type DiscountRequest = DiscountChoice | null | undefined;

/** Os descontos do pedido: a soma, a parte dada no pedido todo e o motivo (um por pedido). */
export interface OrderDiscount {
  total: string;
  own: GivenDiscount | null;
  reason: string | null;
}

/** As linhas com o desconto e o resumo; sem `discount` = pedido sem desconto nenhum. */
export interface DiscountedOrder {
  items: OrderEntry[];
  discount?: OrderDiscount;
}

export interface DiscountInput {
  /** As linhas com o preço normal. */
  entries: OrderEntry[];
  /** Um pedido de desconto por linha, na mesma ordem. */
  requests: DiscountRequest[];
  /** A posição (de 1) de cada linha no pedido salvo, na mesma ordem; ausente = não se sabe. */
  savedLines?: (number | undefined)[];
  order: DiscountRequest;
  /** Ausente mantém o motivo salvo. */
  reason: string | null | undefined;
  deliveryFee: string;
  /** O pedido como estava, na edição. */
  before?: DiscountedOrder;
}

/** Um desconto em centavos, com o tipo. */
interface Given {
  kind: GivenDiscount['kind'];
  cents: number;
}

const sumOf = (values: number[]) => values.reduce((sum, v) => sum + v, 0);

const lineCents = (line: OrderLine) => line.quantity * toCents(line.unitPrice);

const grossOf = (entry: OrderEntry) => sumOf(entryLines(entry).map(lineCents));

/** Desconto que encolheu até zero some, junto com o tipo. */
const orNone = (given: Given): Given | null => (given.cents > 0 ? given : null);

/** O desconto escolhido agora para um item. */
function newLineGiven(entry: OrderEntry, choice: DiscountChoice): Given {
  const name = `"${entry.productName}"`;
  const gross = grossOf(entry);
  const target = { name, gross, quantity: entry.quantity, fee: 0 };
  return { kind: choice.kind, cents: discountCents(choice, target) };
}

/** O desconto salvo do item, que nunca passa do valor de hoje da linha. */
function keptLineGiven(
  entry: OrderEntry,
  saved: SavedLineDiscount | null,
): Given | null {
  if (!saved) return null;
  const kept = keptCents(saved.given, entry.quantity, saved.quantity);
  const cents = Math.min(kept, grossOf(entry));
  return orNone({ kind: saved.given.kind, cents });
}

function lineGivens(input: DiscountInput): (Given | null)[] {
  const { entries, requests } = input;
  const asked = entries.map((entry, index) => ({
    entry,
    keeps: requests[index] === undefined,
    savedLine: input.savedLines?.[index],
  }));
  const saved = savedDiscountsFor(asked, input.before?.items ?? []);
  return entries.map((entry, index) => {
    const request = requests[index];
    if (request) return newLineGiven(entry, request);
    return keptLineGiven(entry, saved[index]);
  });
}

/** O que os itens somavam no pedido salvo, já sem o desconto próprio de cada um. */
function savedNet(before: DiscountedOrder): number {
  return sumOf(
    before.items.map(
      (entry) => grossOf(entry) - toCents(entry.lineDiscount?.amount ?? '0'),
    ),
  );
}

function orderGiven(input: DiscountInput, net: number): Given | null {
  const { order, before } = input;
  if (order) {
    const fee = toCents(input.deliveryFee);
    const target = { name: 'o pedido', gross: net, quantity: 1, fee };
    return { kind: order.kind, cents: discountCents(order, target) };
  }
  const saved = before?.discount?.own;
  if (order === null || !saved || !before) return null;
  const kept = keptCents(saved, net, savedNet(before));
  return orNone({ kind: saved.kind, cents: Math.min(kept, net) });
}

const withLineTotal = (line: OrderLine, cents: number): OrderLine =>
  cents > 0 ? { ...line, discount: formatCents(cents) } : line;

/** Põe o desconto nas linhas do item: o próprio e a parte do pedido, repartidos pelo valor. */
function discounted(
  entry: OrderEntry,
  own: Given | null,
  share: number,
): OrderEntry {
  const weights = entryLines(entry).map(lineCents);
  const parts = spreadCents((own?.cents ?? 0) + share, weights);
  const childParts = parts.slice(entry.choice ? 2 : 1);
  return {
    ...entry,
    ...(parts[0] > 0 && { discount: formatCents(parts[0]) }),
    choice: entry.choice && withLineTotal(entry.choice, parts[1]),
    addons: entry.addons.map((a, i) => withLineTotal(a, childParts[i])),
    ...(own && { lineDiscount: toGiven(own) }),
  };
}

const toGiven = ({ kind, cents }: Given): GivenDiscount => ({
  kind,
  amount: formatCents(cents),
});

/** O motivo que veio no corpo ou, sem o campo, o salvo. */
const reasonOf = ({ reason, before }: DiscountInput): string | null =>
  reason === undefined ? (before?.discount?.reason ?? null) : reason;

/**
 * Aplica os descontos ao pedido. O do item inclui o pão e os adicionais dele; o do pedido é
 * calculado por último e repartido pelas linhas, para os rankings somarem o que foi cobrado.
 *
 * @example applyDiscounts({ entries: [acai], requests: [{ kind: 'GIFT', value: null }], order: undefined, reason: undefined, deliveryFee: '0.00' }).discount?.total // '22.00'
 */
export function applyDiscounts(input: DiscountInput): DiscountedOrder {
  const lines = lineGivens(input);
  const nets = input.entries.map(
    (entry, index) => grossOf(entry) - (lines[index]?.cents ?? 0),
  );
  const order = orderGiven(input, sumOf(nets));
  const orderCents = order?.cents ?? 0;
  const total = sumOf(input.entries.map(grossOf)) - sumOf(nets) + orderCents;
  if (total === 0) return { items: input.entries };
  const shares = spreadCents(orderCents, nets);
  return {
    items: input.entries.map((e, i) => discounted(e, lines[i], shares[i])),
    discount: {
      total: formatCents(total),
      own: order && toGiven(order),
      reason: reasonOf(input),
    },
  };
}
