import { ConflictException, Inject, Injectable } from '@nestjs/common';
import type { SessionUser } from '../auth/session-user.js';
import { CLOSING_LOOKUP, type ClosingLookup } from '../closing/closing.api.js';
import { CLOCK, type Clock } from '../common/clock.js';
import { findUncanceledOrder } from './editable-order.js';
import { owesCash, usedMethodIds } from './order-cash-settlement.js';
import { statusEvent } from './order-events.js';
import {
  ORDER_REPOSITORY,
  type OrderRecord,
  type OrderRepository,
} from './order-repository.js';
import { parseFromStatus, staleStatus } from './order-status.service.js';
import { ORDER_CATALOG, type OrderCatalog } from './orders.api.js';

/**
 * "Motoboy acertou" (2026-12-23): a entrega em Dinheiro que saiu vai para Entregue quando ele
 * volta com o dinheiro. É rota própria porque o avançar da lista continua parando em Saiu
 * (2026-11-08, card 8). Não mexe em valor, forma nem partes.
 */
@Injectable()
export class OrderCashSettlementService {
  constructor(
    @Inject(ORDER_REPOSITORY) private readonly orders: OrderRepository,
    @Inject(ORDER_CATALOG) private readonly catalog: OrderCatalog,
    @Inject(CLOSING_LOOKUP) private readonly closings: ClosingLookup,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** @example await settlements.settle(caixa, 7, { from: 'OUT_FOR_DELIVERY' }) // → Entregue */
  async settle(
    user: SessionUser,
    id: number,
    body: unknown,
  ): Promise<OrderRecord> {
    const from = parseFromStatus(body);
    const { order } = await findUncanceledOrder(
      this.orders,
      this.closings,
      user,
      id,
    );
    if (order.status !== from) staleStatus(order, from);
    await this.assertCashOnTheRoad(order);
    const changed = await this.orders.updateStatus(
      id,
      { from, to: 'DELIVERED', at: this.clock() },
      statusEvent(user.id, from, 'DELIVERED'),
    );
    return changed ?? staleStatus(order, from);
  }

  private async assertCashOnTheRoad(order: OrderRecord): Promise<void> {
    const methods = await Promise.all(
      usedMethodIds(order).map((id) => this.catalog.findPaymentMethod(id)),
    );
    const cashIds = methods.filter((m) => m?.isCash).map((m) => m?.id);
    const out = order.status === 'OUT_FOR_DELIVERY';
    if (out && owesCash(order, (id) => cashIds.includes(id))) return;
    throw new ConflictException(
      `Pedido #${order.dayNumber} não tem dinheiro a acertar com o motoboy: esperado entrega em Saiu, com Dinheiro e sem a marca Pago`,
    );
  }
}
