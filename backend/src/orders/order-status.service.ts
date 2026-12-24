import {
  ConflictException,
  Inject,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { SessionUser } from '../auth/session-user.js';
import { CLOSING_LOOKUP, type ClosingLookup } from '../closing/closing.api.js';
import { CLOCK, type Clock } from '../common/clock.js';
import { parseChoice, parseObject } from '../common/input-parsers.js';
import { findUncanceledOrder } from './editable-order.js';
import { statusEvent } from './order-events.js';
import {
  ORDER_REPOSITORY,
  type OrderRecord,
  type OrderRepository,
} from './order-repository.js';
import { stepStatus, type OrderStatus } from './order-status.js';

const STEP_LABEL = { 1: 'próximo', [-1]: 'anterior' } as const;
const STATUSES: readonly OrderStatus[] = [
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
];

/**
 * O status que a tela mostrava (`{ from }`): o passo só vale a partir dele (2026-10-15: dois
 * cliques rápidos pulavam o "Saiu").
 *
 * @example parseFromStatus({ from: 'PREPARING' }) // 'PREPARING'
 */
export function parseFromStatus(body: unknown): OrderStatus {
  const fields = parseObject(body, 'status de origem ({ from })');
  return parseChoice(fields.from, 'from', STATUSES);
}

/**
 * 409 da tela desatualizada: outro clique ou outro aparelho já mudou a etapa.
 *
 * @example staleStatus(order, 'PREPARING') // "Pedido #7 já está em OUT_FOR_DELIVERY, …"
 */
export function staleStatus(order: OrderRecord, from: OrderStatus): never {
  throw new ConflictException(
    `Pedido #${order.dayNumber} já está em ${order.status}, não em ${from}: esperado o status que a tela mostrava (outro clique ou outra tela já mudou)`,
  );
}

/**
 * Status de destino do passo: 422 para pedido sem tipo (importado da planilha), 409 se a tela
 * estava desatualizada ou se não há passo nessa direção.
 *
 * @example nextStatusOf(order, 'PREPARING', 1) // 'OUT_FOR_DELIVERY' (entrega)
 */
function nextStatusOf(
  order: OrderRecord,
  from: OrderStatus,
  direction: 1 | -1,
): OrderStatus {
  if (order.type === null)
    throw new UnprocessableEntityException(
      `Pedido ${order.id} importado da planilha não tem status: esperado um pedido com tipo (balcão ou entrega)`,
    );
  if (order.status !== from) staleStatus(order, from);
  const to = stepStatus(order.type, from, direction);
  if (!to)
    throw new ConflictException(
      `Pedido ${order.id} já está em ${from}: esperado um status com ${STEP_LABEL[direction]}`,
    );
  return to;
}

/**
 * Andamento do pedido pela lista do caixa: um clique avança, a seta volta um passo. Cada passo
 * grava a hora (o "há 12 min" da lista) e vai para o histórico.
 */
@Injectable()
export class OrderStatusService {
  constructor(
    @Inject(ORDER_REPOSITORY) private readonly orders: OrderRepository,
    @Inject(CLOSING_LOOKUP) private readonly closings: ClosingLookup,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** @example await statuses.advance(user, 7, { from: 'PREPARING' }) // → Saiu */
  advance(user: SessionUser, id: number, body: unknown): Promise<OrderRecord> {
    return this.step(user, id, 1, body);
  }

  /** @example await statuses.revert(user, 7, { from: 'OUT_FOR_DELIVERY' }) // → Em preparo */
  revert(user: SessionUser, id: number, body: unknown): Promise<OrderRecord> {
    return this.step(user, id, -1, body);
  }

  private async step(
    user: SessionUser,
    id: number,
    direction: 1 | -1,
    body: unknown,
  ): Promise<OrderRecord> {
    const from = parseFromStatus(body);
    const { order } = await findUncanceledOrder(
      this.orders,
      this.closings,
      user,
      id,
    );
    const to = nextStatusOf(order, from, direction);
    const changed = await this.orders.updateStatus(
      id,
      { from, to, at: this.clock() },
      statusEvent(user.id, from, to),
    );
    return changed ?? staleStatus(order, from);
  }
}
