import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import type { SessionUser } from '../auth/session-user.js';
import {
  CLOSING_LOOKUP,
  type ClosingLookup,
  type ClosingRecord,
} from '../closing/closing.api.js';
import { BUSINESS_TIMEZONE, CLOCK, type Clock } from '../common/clock.js';
import { CashierLockGuard } from './cashier-lock.guard.js';
import {
  DELIVERY_CODE_SOURCE,
  deliveryCodeFor,
  type DeliveryCodeSource,
} from './delivery-code.js';
import { DiscountReleaseService } from './discount-release.service.js';
import { discountedOrder, freeOrderInCash } from './discounted-order.js';
import { findUncanceledOrder } from './editable-order.js';
import { findViewableOrder } from './viewable-order.js';
import { isSensitiveEdit } from './order-lock.js';
import {
  COUNTER_DELIVERY,
  counterCustomer,
  deliveryZoneOf,
  editContextOf,
  keptForPriceList,
  orderDataOf,
  type DeliveryData,
  type PaidWith,
  type ResolveContext,
} from './order-assembly.js';
import { createdOrderEvent, editEventsOf } from './order-events.js';
import {
  assertNoFiadoPayment,
  withFiado,
  type WithFiado,
} from './order-fiado.js';
import { parseOrderInput, type OrderInput } from './order-input.js';
import {
  assertFiado,
  assertPrepaid,
  resolveIfoodPaymentMethod,
  resolvePaymentMethod,
} from './order-payment.js';
import { priceListOf } from './price-list.js';
import { assertPaymentCovers } from './payment-parts.js';
import { flattenEntries } from './order-item-tree.js';
import { orderAmount } from './order-pricing.js';
import { priceItemsForDay } from './priced-items.js';
import {
  ORDER_REPOSITORY,
  type OrderData,
  type OrderRecord,
  type OrderRepository,
  type OrderSaveResponse,
} from './order-repository.js';
import {
  ORDER_CATALOG,
  type CustomerEntry,
  type DeliveryZoneEntry,
  type OrderCatalog,
} from './orders.api.js';
import { isLiveNight } from '../closing/live-night.js';
import { hasAddedEntries } from './added-entries.js';
import { initialStatus } from './order-status.js';
import { stockChangeFor, type SaleNeed } from './stock-needs.js';

@Injectable()
export class OrderService {
  constructor(
    @Inject(ORDER_REPOSITORY) private readonly orders: OrderRepository,
    @Inject(ORDER_CATALOG) private readonly catalog: OrderCatalog,
    @Inject(CLOSING_LOOKUP) private readonly closings: ClosingLookup,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(BUSINESS_TIMEZONE) private readonly timeZone: string,
    @Inject(CashierLockGuard) private readonly lock: CashierLockGuard,
    @Inject(DELIVERY_CODE_SOURCE) private readonly codes: DeliveryCodeSource,
    @Inject(DiscountReleaseService)
    private readonly discounts: DiscountReleaseService,
  ) {}

  /**
   * Lança um pedido no fechamento da data escolhida (padrão: hoje). Balcão grava taxa 0; entrega
   * exige cliente e copia a taxa do bairro dele, salvo sobrescrita informada.
   *
   * @example await service.create(user, { amount: 30, type: 'COUNTER', paymentMethodId: 1 });
   */
  async create(
    user: SessionUser,
    body: unknown,
    rawDate?: string,
  ): Promise<WithFiado<OrderSaveResponse>> {
    const input = parseOrderInput(body);
    const closing = await this.closings.getOrCreateFor(user, rawDate);
    this.closings.assertEditable(user, closing);
    const live = this.isLive(closing.businessDate);
    const { data, needs } = await this.resolveOrderData(input, {
      businessDate: closing.businessDate,
      status: initialStatus(live),
    });
    const approval = await this.discounts.approve(user, input, body);
    const stock = stockChangeFor(live, user.id, needs);
    const event = createdOrderEvent(user.id, data, approval.managerId);
    const saved = await approval.spend(() =>
      this.orders.create(closing.id, user.id, data, stock, event),
    );
    return this.attachFiado({ ...saved, live });
  }

  /**
   * Na noite ao vivo, acrescentar item devolve o pedido para a chapa (Em preparo) com a hora
   * nova (card 8, 2026-11-08): o "+ Item" e o Editar que acrescenta mandam comanda para a chapa.
   */
  private withAddedStatus(
    order: OrderRecord,
    data: OrderData,
    live: boolean,
  ): { data: OrderData; reverted: boolean } {
    const unchanged = { data, reverted: false };
    if (!live || order.status === 'PREPARING') return unchanged;
    if (!hasAddedEntries(order.items, data.items)) return unchanged;
    const at = this.clock();
    return {
      data: { ...data, status: 'PREPARING', statusChangedAt: at },
      reverted: true,
    };
  }

  /**
   * Editar mantém o status (o que não existe no tipo novo volta para Em preparo). Baixar o
   * valor ou trocar a forma fora da trava do caixa pede a senha do admin (2026-10-15). Fiado com
   * recebimento ativo não edita (2026-10-25): estorna antes. Acrescentar item na noite ao vivo
   * volta para Em preparo (2026-11-08).
   */
  async replace(
    user: SessionUser,
    id: number,
    body: unknown,
  ): Promise<WithFiado<OrderSaveResponse>> {
    const input = parseOrderInput(body);
    const { order, closing } = await this.findEditable(user, id);
    await assertNoFiadoPayment(this.orders, order);
    const live = this.isLive(closing.businessDate);
    const resolved = await this.resolveOrderData(
      input,
      editContextOf(order, closing.businessDate, input.type),
    );
    const { data, reverted } = this.withAddedStatus(order, resolved.data, live);
    const approval = await this.discounts.approve(user, input, body);
    const stock = stockChangeFor(live, user.id, resolved.needs);
    const edit = { before: order, after: data, reverted };
    const saved = await approval.spend(async () => {
      const managerId =
        approval.managerId ?? (await this.unlockEdit(user, edit, body));
      const events = editEventsOf(user.id, managerId, edit);
      return this.orders.update(order.id, data, stock, events);
    });
    return this.attachFiado({ ...saved, live });
  }

  /** A trava do caixa na edição que mexe no dinheiro; quem já liberou o desconto liberou a edição. */
  private async unlockEdit(
    user: SessionUser,
    { before, after }: { before: OrderRecord; after: OrderData },
    body: unknown,
  ): Promise<number | null> {
    if (!isSensitiveEdit(before, after)) return null;
    return this.lock.authorize(user, before, body);
  }

  /**
   * O pedido com o bloco `fiado` (null quando não é fiado), para toda resposta de pedido.
   *
   * @example (await service.attachFiado(record)).fiado?.remaining // '47.00'
   */
  async attachFiado<T extends OrderRecord>(record: T): Promise<WithFiado<T>> {
    const [attached] = await withFiado(this.orders, [record]);
    return attached;
  }

  /**
   * Um pedido pelo id, para a janela do pedido na aba Fiado (2026-10-27): ver `findViewableOrder`.
   *
   * @example (await service.findViewable(caixa, 7)).items
   */
  findViewable(user: SessionUser, id: number): Promise<WithFiado<OrderRecord>> {
    return findViewableOrder(this.orders, this.closings, user, id);
  }

  /** Noite em andamento (hoje, ou ontem de madrugada): ver `isLiveNight`. */
  private isLive(businessDate: string): boolean {
    return isLiveNight(businessDate, this.clock(), this.timeZone);
  }

  async listFor(
    user: SessionUser,
    rawDate?: string,
  ): Promise<WithFiado<OrderRecord>[]> {
    const closing = await this.closings.getFor(user, rawDate);
    return withFiado(this.orders, await this.orders.listByClosing(closing.id));
  }

  async listByDate(rawDate: string): Promise<WithFiado<OrderRecord>[]> {
    const closing = await this.closings.getByDate(rawDate);
    return withFiado(this.orders, await this.orders.listByClosing(closing.id));
  }

  /** O pedido e o fechamento dele: o dia do fechamento dá o preço das linhas novas. */
  private findEditable(
    user: SessionUser,
    id: number,
  ): Promise<{ order: OrderRecord; closing: ClosingRecord }> {
    return findUncanceledOrder(this.orders, this.closings, user, id);
  }

  /**
   * `businessDate` = dia do fechamento do pedido (preço da época para as linhas novas);
   * `previous` = linhas do pedido em edição, que mantêm o preço gravado.
   */
  private async resolveOrderData(
    input: OrderInput,
    context: ResolveContext,
  ): Promise<{ data: OrderData; needs: SaleNeed[] }> {
    const chosen = await this.resolvePaidWith(input, context);
    const delivery = await this.resolveDelivery(
      input,
      context.previousCode ?? null,
    );
    const lines = await this.priceItems(input, context);
    const { deliveryFee } = delivery;
    const order = discountedOrder(input, lines, context, deliveryFee);
    const amount = orderAmount(flattenEntries(order.items), deliveryFee);
    const { discount } = order;
    const paid = await freeOrderInCash(this.catalog, chosen, {
      amount,
      discount,
    });
    await assertPaymentCovers(this.catalog, paid.input, paid.method, amount);
    assertPrepaid(input.prepaid, paid.method, paid.input);
    const priced = { amount, ...order, delivery, status: context.status };
    return { data: orderDataOf(input, paid, priced), needs: lines.needs };
  }

  /** Linhas com o preço do dia do fechamento; as da edição guardam o da época (ver keptForPriceList). */
  private priceItems(
    input: OrderInput,
    context: ResolveContext,
  ): ReturnType<typeof priceItemsForDay> {
    return priceItemsForDay(
      this.catalog,
      input.items,
      context.businessDate,
      keptForPriceList(input.type, context),
      priceListOf(input.type),
    );
  }

  /**
   * A forma do pedido: a escolhida (conferida, com a regra do fiado) ou, no iFood (2026-11-23),
   * a forma do iFood com a comissão copiada; a edição guarda a comissão da época.
   */
  private async resolvePaidWith(
    input: OrderInput,
    context: ResolveContext,
  ): Promise<PaidWith> {
    if (input.type !== 'IFOOD') {
      const method = await resolvePaymentMethod(this.catalog, input);
      assertFiado(method, input, context.businessDate);
      return { input, method, commission: null };
    }
    const method = await resolveIfoodPaymentMethod(this.catalog);
    const commission =
      context.before?.ifoodCommissionPercent ??
      (await this.catalog.findIfoodCommissionPercent());
    return {
      input: { ...input, paymentMethodId: method.id },
      method,
      commission,
    };
  }

  /**
   * Balcão: sem bairro e taxa 0; o nome digitado (conta aberta ou "pelo nome") vai em
   * `customerName`, ou, com cliente (fiado), o nome e o telefone do cadastro. Entrega: bairro do
   * cadastro do cliente, taxa do bairro salvo sobrescrita, e cópia de nome/telefone/rua/número/
   * referência naquele momento. O código de entrega: o que o caixa marcou no pedido ou, sem a
   * marcação (tela antiga), o padrão do bairro (ver `deliveryCodeFor`).
   */
  private async resolveDelivery(
    input: OrderInput,
    previousCode: string | null,
  ): Promise<DeliveryData> {
    if (input.customerId === null)
      return { ...COUNTER_DELIVERY, customerName: input.counterName };
    const customer = await this.findCustomer(input.customerId);
    if (input.type === 'COUNTER') return counterCustomer(customer);
    const zone = await this.findActiveZone(deliveryZoneOf(customer));
    return {
      deliveryZoneId: zone.id,
      deliveryFee: input.deliveryFee ?? zone.fee,
      customerId: customer.id,
      customerName: customer.name,
      customerPhone: customer.phone,
      customerStreet: customer.street,
      customerNumber: customer.number,
      customerReference: customer.reference,
      deliveryCode: deliveryCodeFor(
        input.requiresDeliveryCode ?? zone.requiresDeliveryCode,
        previousCode,
        this.codes,
      ),
    };
  }

  private async findCustomer(id: number): Promise<CustomerEntry> {
    const customer = await this.catalog.findCustomer(id);
    if (customer) return customer;
    throw new BadRequestException(
      `Cliente ${id} inexistente: esperado id de um cliente em customers`,
    );
  }

  private async findActiveZone(id: number): Promise<DeliveryZoneEntry> {
    const zone = await this.catalog.findDeliveryZone(id);
    if (zone?.active) return zone;
    throw new BadRequestException(
      `Bairro ${id} do cliente inexistente ou inativo: esperado bairro ativo em delivery_zones`,
    );
  }
}
