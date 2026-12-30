// As regras do desconto que dependem do pedido inteiro (card 23, 2026-12-30): o iFood não aceita e o
// pedido que ficou em R$ 0,00 vai para a forma Dinheiro.
import { UnprocessableEntityException } from '@nestjs/common';
import { toCents } from '../common/money.js';
import type { PaidWith, ResolveContext } from './order-assembly.js';
import { applyDiscounts, type DiscountedOrder } from './order-discount.js';
import type { OrderInput } from './order-input.js';
import type { OrderCatalog, PaymentMethodEntry } from './orders.api.js';
import type { PricedItems } from './priced-items.js';

/**
 * As linhas do pedido com os descontos do corpo e, na edição, os salvos. O iFood paga pelo app: lá
 * o desconto é dado pela própria loja no iFood.
 *
 * @example discountedOrder(input, priced, context, '0.00').discount?.total // '22.00'
 */
export function discountedOrder(
  input: OrderInput,
  priced: Pick<PricedItems, 'items' | 'discounts' | 'savedLines'>,
  context: ResolveContext,
  deliveryFee: string,
): DiscountedOrder {
  const result = applyDiscounts({
    entries: priced.items,
    requests: priced.discounts,
    savedLines: priced.savedLines,
    order: input.discount,
    reason: input.discountReason,
    deliveryFee,
    before: {
      items: context.previous ?? [],
      discount: context.before?.discount,
    },
  });
  if (input.type !== 'IFOOD' || !result.discount) return result;
  throw new UnprocessableEntityException(
    `Pedido do iFood (IFOOD) não aceita desconto: recebido ${result.discount.total}, esperado tirar o desconto antes`,
  );
}

/** O que não combina com R$ 0,00: não há o que dever, dividir, trocar nem adiantar. */
function freeOrderProblem({ input, method }: PaidWith): string | null {
  if (method?.isFiado) return `fiado (forma ${method.id})`;
  if (input.paymentParts.length > 0)
    return `pagamento dividido em ${input.paymentParts.length} partes`;
  if (input.changeFor !== null) return `troco para ${input.changeFor}`;
  return input.prepaid ? 'entrega já paga ("prepaid")' : null;
}

async function cashMethodOf(
  catalog: Pick<OrderCatalog, 'findCashPaymentMethod'>,
): Promise<PaymentMethodEntry> {
  const cash = await catalog.findCashPaymentMethod();
  if (cash) return cash;
  throw new UnprocessableEntityException(
    'Pedido de 0.00 fica na forma Dinheiro: recebido nenhuma ativa, esperado uma forma marcada como dinheiro em Cadastros',
  );
}

/**
 * O pedido que o desconto zerou fica em Dinheiro, com 0.00: sem forma ele seria um "A pagar" que
 * ninguém consegue receber. Os outros seguem com a forma escolhida.
 *
 * @example (await freeOrderInCash(catalog, paid, { amount: '0.00', discount })).method?.isCash // true
 */
export async function freeOrderInCash(
  catalog: Pick<OrderCatalog, 'findCashPaymentMethod'>,
  paid: PaidWith,
  order: { amount: string; discount?: DiscountedOrder['discount'] },
): Promise<PaidWith> {
  if (!order.discount || toCents(order.amount) > 0) return paid;
  const problem = freeOrderProblem(paid);
  if (problem)
    throw new UnprocessableEntityException(
      `Pedido de 0.00 não aceita ${problem}: esperado uma forma só, sem troco`,
    );
  const method = await cashMethodOf(catalog);
  const input = {
    ...paid.input,
    paymentMethodId: method.id,
    paymentMode: null,
  };
  return { ...paid, input, method };
}
