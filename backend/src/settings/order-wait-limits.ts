import { BadRequestException } from '@nestjs/common';
import { parseObject } from '../common/input-parsers.js';
import { describeReceived } from '../common/received-value.js';

// Quadro do layout novo do Caixa (2026-12-23): em quantos minutos em preparo o pedido fica
// amarelo (demorando) e vermelho (atrasado). Os dois numa chave só porque um depende do outro.

export interface OrderWaitLimits {
  slowMinutes: number;
  lateMinutes: number;
}

export const ORDER_WAIT_LIMITS_KEY = 'order_wait_limits';

/** Escolha do usuário (2026-12-23): amarelo com 30 min e vermelho com 50. */
export const DEFAULT_ORDER_WAIT_LIMITS: OrderWaitLimits = {
  slowMinutes: 30,
  lateMinutes: 50,
};

const MAX_WAIT_MINUTES = 240;

function parseWaitMinutes(raw: unknown, field: keyof OrderWaitLimits): number {
  const whole = typeof raw === 'number' && Number.isInteger(raw);
  if (whole && raw >= 1 && raw <= MAX_WAIT_MINUTES) return raw;
  throw new BadRequestException(
    `Campo "${field}" inválido: recebido ${describeReceived(raw)}, esperado inteiro de 1 a ${MAX_WAIT_MINUTES} (minutos)`,
  );
}

/**
 * Os dois limites do quadro, em minutos; demorando vem sempre antes de atrasado.
 *
 * @example parseOrderWaitLimits({ slowMinutes: 25, lateMinutes: 40 }).lateMinutes // 40
 */
export function parseOrderWaitLimits(raw: unknown): OrderWaitLimits {
  const fields = parseObject(raw, 'limites ({ slowMinutes, lateMinutes })');
  const slowMinutes = parseWaitMinutes(fields.slowMinutes, 'slowMinutes');
  const lateMinutes = parseWaitMinutes(fields.lateMinutes, 'lateMinutes');
  if (slowMinutes < lateMinutes) return { slowMinutes, lateMinutes };
  throw new BadRequestException(
    `Campo "orderWaitLimits" inválido: recebido demorando ${slowMinutes} e atrasado ${lateMinutes}, esperado demorando menor que atrasado`,
  );
}

/**
 * Os limites gravados em JSON; ausente ou estragado vira o padrão.
 *
 * @example readStoredOrderWaitLimits(null).slowMinutes // 30
 */
export function readStoredOrderWaitLimits(
  stored: string | null,
): OrderWaitLimits {
  if (stored === null) return DEFAULT_ORDER_WAIT_LIMITS;
  try {
    return parseOrderWaitLimits(JSON.parse(stored));
  } catch {
    return DEFAULT_ORDER_WAIT_LIMITS;
  }
}
