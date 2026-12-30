// Linhas públicas dos pedidos (Bloco 6 da refatoração, 2026-12-14): selects, mapeadores e somas que os
// adaptadores Prisma de outros módulos (relatório, análise, fiado, consumo interno) usam ao ler as tabelas
// de pedido. Só leitura e formato de dados: gravar pedido continua interno (prisma-order.repository.ts).
import { fromDbDate } from '../common/db-date.js';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import type { DiscountKind } from './discount-math.js';
import type { PaymentMode } from './order-input.js';
import { nestItems, type StoredItem } from './order-item-tree.js';
import type { OrderEntry, OrderLine, OrderRemoval } from './order-pricing.js';
import type { PaymentPart } from './payment-parts.js';

type OrderItemRow = Prisma.OrderItemGetPayload<object>;
/** Só o pedido tem desconto (2026-12-30): o consumo interno já sai pelo custo. */
type DiscountColumn = 'discount' | 'ownDiscount' | 'discountKind';

// Linha do pedido ou do consumo interno: as duas tabelas têm o mesmo formato, só muda o dono.
type ItemRow = Omit<OrderItemRow, 'orderId' | DiscountColumn> &
  Partial<Pick<OrderItemRow, DiscountColumn>>;

type StoredDiscount = Pick<StoredItem, 'discount' | 'lineDiscount'>;

/** O desconto da linha; os campos ficam ausentes quando ela não tem nenhum. */
function storedDiscountOf(item: ItemRow): StoredDiscount {
  const { discount, ownDiscount, discountKind } = item;
  return {
    ...(discount?.gt(0) && { discount: discount.toFixed(2) }),
    ...(discountKind &&
      ownDiscount && {
        lineDiscount: { kind: discountKind, amount: ownDiscount.toFixed(2) },
      }),
  };
}

const toStored = (item: ItemRow): StoredItem => ({
  id: item.id,
  parentItemId: item.parentItemId,
  note: item.note,
  isChoice: item.isChoice,
  productId: item.productId,
  productName: item.productName,
  menuNumber: item.menuNumber,
  categoryName: item.categoryName,
  quantity: item.quantity,
  unitPrice: item.unitPrice.toFixed(2),
  unitCmv: item.unitCmv?.toFixed(2) ?? null,
  cmvComplete: item.cmvComplete,
  // A coluna JSON só recebe o que `priceOrderEntries` montou.
  removals: item.removals as OrderRemoval[],
  ...storedDiscountOf(item),
});

/**
 * Linhas do banco (em ordem de id) em árvore: item com observação e adicionais.
 *
 * @example toEntries(row.items)[0].addons
 */
export function toEntries(rows: ItemRow[]): OrderEntry[] {
  return nestItems(rows.map(toStored));
}

/** Linha filha: adicional ou a escolha obrigatória (o pão), marcada por `isChoice`. */
type ChildItemData<Owner> = OrderLine & Owner & { isChoice: boolean };

/** Item pronto para o `create` do Prisma, com a chave do dono nele e nas filhas. */
export type NestedItemData<Owner> = OrderLine &
  Owner & {
    note: string | null;
    addons: { create: ChildItemData<Owner>[] };
    ownDiscount?: string;
    discountKind?: DiscountKind;
  };

/**
 * Dados de gravação de um item com a escolha e os adicionais como linhas filhas (a escolha
 * primeiro); o dono (pedido ou consumo) já existe, então todas levam a chave dele.
 *
 * @example nestedItemData(entry, { orderId: 7 }).addons.create[0].orderId // 7
 */
export function nestedItemData<Owner extends Record<string, number>>(
  { choice, addons, lineDiscount, ...line }: OrderEntry,
  owner: Owner,
): NestedItemData<Owner> {
  const chosen = choice ? [{ ...choice, ...owner, isChoice: true }] : [];
  const extras = addons.map((addon) => ({
    ...addon,
    ...owner,
    isChoice: false,
  }));
  return {
    ...line,
    ...owner,
    ...(lineDiscount && {
      ownDiscount: lineDiscount.amount,
      discountKind: lineDiscount.kind,
    }),
    addons: { create: [...chosen, ...extras] },
  };
}

/**
 * As partes do pagamento dividido na ordem em que o caixa digitou (card 2, 2026-11-08): o
 * `include` de toda leitura de pedido (lista, relatório, período e Análise).
 */
export const PAYMENT_PARTS_IN_ORDER = {
  orderBy: { position: 'asc' },
} as const satisfies Prisma.OrderPaymentPartFindManyArgs;

/** A linha da tabela como o Prisma dá: o valor é `Decimal`. */
interface PaymentPartRow {
  paymentMethodId: number;
  paymentMode: PaymentMode | null;
  amount: Prisma.Decimal;
}

/**
 * Uma parte gravada no formato da API (valor com 2 casas).
 *
 * @example toPaymentPart({ paymentMethodId: 1, paymentMode: null, amount: new Decimal(20) }).amount // '20.00'
 */
export function toPaymentPart(row: PaymentPartRow): PaymentPart {
  return {
    paymentMethodId: row.paymentMethodId,
    paymentMode: row.paymentMode,
    amount: row.amount.toFixed(2),
  };
}

/**
 * Soma dos recebimentos não estornados de cada pedido, numa consulta agrupada (também nas
 * listas do fiado).
 *
 * @example (await paidByOrder(prisma, [12])).get(12) // '20.00'
 */
export async function paidByOrder(
  prisma: PrismaClient,
  orderIds: number[],
): Promise<Map<number, string>> {
  const sums = await prisma.fiadoPayment.groupBy({
    by: ['orderId'],
    where: { orderId: { in: orderIds }, canceledAt: null },
    _sum: { amount: true },
  });
  return new Map(
    sums.map((sum) => [sum.orderId, sum._sum.amount?.toFixed(2) ?? '0.00']),
  );
}

/**
 * A última noite com recebimento não estornado de cada pedido (2026-11-01): pedido sem
 * recebimento não entra no mapa.
 *
 * @example (await lastPaidNights(prisma, [12])).get(12) // '2026-11-01'
 */
export async function lastPaidNights(
  prisma: PrismaClient,
  orderIds: number[],
): Promise<Map<number, string>> {
  const rows = await prisma.fiadoPayment.findMany({
    where: { orderId: { in: orderIds }, canceledAt: null },
    select: { orderId: true, closing: { select: { businessDate: true } } },
    orderBy: { closing: { businessDate: 'asc' } },
  });
  // Em ordem de data: a noite mais nova de cada pedido fica por último no mapa.
  return new Map(
    rows.map((row) => [row.orderId, fromDbDate(row.closing.businessDate)]),
  );
}
