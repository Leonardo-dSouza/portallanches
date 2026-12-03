import { formatQuantity } from '../api/quantity';
import type { StockItem, StockLastMovement } from '../api/types';
import {
  addDays,
  formatDate,
  formatDayMonth,
  parseDateKey,
  toDateKey,
} from '../history/date-keys';
import { formatMovementQuantity } from './movement-format';

export type AlertTone = 'danger' | 'warning';

export interface StockAlert {
  label: string;
  tone: AlertTone;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const TIME_ZONE = 'America/Sao_Paulo';

const DATE_IN_TZ = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const TIME_IN_TZ = new Intl.DateTimeFormat('pt-BR', {
  timeZone: TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

function toMilli(quantity: string): bigint {
  const [integerPart, decimals = ''] = quantity.split('.');
  return (
    BigInt(integerPart) * 1000n + BigInt(decimals.padEnd(3, '0').slice(0, 3))
  );
}

function toSignedMilli(quantity: string): bigint {
  return quantity.startsWith('-')
    ? -toMilli(quantity.slice(1))
    : toMilli(quantity);
}

function fromMilli(milli: bigint): string {
  const decimals = String(milli % 1000n)
    .padStart(3, '0')
    .replace(/0+$/, '');
  const integerPart = String(milli / 1000n);
  return decimals ? `${integerPart}.${decimals}` : integerPart;
}

/** Dias corridos de `from` até `to` (datas `YYYY-MM-DD`). */
function daysBetween(from: string, to: string): number {
  const start = parseDateKey(from)?.getTime() ?? 0;
  const end = parseDateKey(to)?.getTime() ?? 0;
  return Math.round((end - start) / DAY_MS);
}

/** "Vence hoje", "Vence amanhã" ou "Vence em 5 dias (30/09)". */
export function expiryLabel(expiresOn: string, today: string): string {
  const days = daysBetween(today, expiresOn);
  if (days === 0) return 'Vence hoje';
  if (days === 1) return 'Vence amanhã';
  return `Vence em ${days} dias (${formatDate(expiresOn).slice(0, 5)})`;
}

/**
 * Alertas de um insumo na ordem: Zerado, Conferir, Vencido, Vence em N dias, Abaixo do mínimo.
 *
 * @example alertsOf(item, '2026-09-25') // [{ label: 'Vence amanhã', tone: 'warning' }]
 */
export function alertsOf(item: StockItem, today: string): StockAlert[] {
  const { flags, nextExpiry, minStock, countUnit } = item;
  const alerts: StockAlert[] = [];
  if (flags.outOfStock) alerts.push({ label: 'Zerado', tone: 'danger' });
  // Vendeu além do saldo do sistema: a entrada ou o ajuste acerta (decisão de 2026-10-09).
  if (flags.oversold && item.oversold !== null)
    alerts.push({
      label: `Conferir: vendeu ${formatQuantity(item.oversold)} ${countUnit} além do estoque`,
      tone: 'danger',
    });
  if (flags.expired && nextExpiry)
    alerts.push({
      label: `Vencido em ${formatDate(nextExpiry).slice(0, 5)}`,
      tone: 'danger',
    });
  if (flags.expiringSoon && nextExpiry)
    alerts.push({ label: expiryLabel(nextExpiry, today), tone: 'warning' });
  if (flags.belowMin && minStock !== null)
    alerts.push({
      label: `Abaixo do mínimo (${formatQuantity(minStock)} ${countUnit})`,
      tone: 'danger',
    });
  return alerts;
}

export const isCritical = (item: StockItem): boolean =>
  Object.values(item.flags).some(Boolean);

/**
 * Próxima validade com a quantidade dos lotes que vencem nela ("05/12 · 6 un").
 *
 * @example formatNextExpiry(item) // '05/12 · 6 un'
 */
export function formatNextExpiry(item: StockItem): string {
  if (!item.nextExpiry) return '—';
  const dateLabel = formatDayMonth(item.nextExpiry);
  const totalMilli = item.lots
    .filter((lot) => lot.expiresOn === item.nextExpiry)
    .reduce((sum, lot) => sum + toMilli(lot.remaining), 0n);
  if (totalMilli <= 0n) return dateLabel;
  return `${dateLabel} · ${formatQuantity(fromMilli(totalMilli))} ${item.countUnit}`;
}

function movementWhen(iso: string, today: string): string {
  const date = new Date(iso);
  const dateKey = DATE_IN_TZ.format(date);
  if (dateKey === today) {
    const time = TIME_IN_TZ.format(date).replace(':', 'h');
    return `hoje ${time}`;
  }
  const todayDate = parseDateKey(today);
  if (todayDate && dateKey === toDateKey(addDays(todayDate, -1)))
    return 'ontem';
  return formatDayMonth(dateKey);
}

function movementAction(
  movement: StockLastMovement,
  currentQuantity: string,
): string {
  const abs = movement.quantity.startsWith('-')
    ? movement.quantity.slice(1)
    : movement.quantity;
  const qty = formatQuantity(abs);
  switch (movement.kind) {
    case 'SALE':
      return `vendeu ${qty}`;
    case 'ENTRY':
      return `entrou ${qty}`;
    case 'SALE_RETURN':
      return `devolveu ${qty}`;
    case 'REVERSAL':
      return `estornou ${qty}`;
    case 'COUNT': {
      const beforeMilli =
        toMilli(currentQuantity) - toSignedMilli(movement.quantity);
      if (beforeMilli < 0n)
        return `ajuste ${formatMovementQuantity(movement.quantity)}`;
      return `ajuste ${formatQuantity(fromMilli(beforeMilli))} → ${formatQuantity(currentQuantity)}`;
    }
  }
}

/**
 * Última movimentação em texto curto ("vendeu 1 · hoje 22h10", "entrou 48 · ontem", "ajuste 40 → 36 · 28/11").
 *
 * @example formatLastMovement(item, '2026-09-25') // 'vendeu 1 · hoje 22h10'
 */
export function formatLastMovement(item: StockItem, today: string): string {
  if (!item.lastMovement) return '—';
  return `${movementAction(item.lastMovement, item.quantity)} · ${movementWhen(item.lastMovement.at, today)}`;
}

/**
 * Prévia da diferença antes de confirmar um ajuste ("No sistema 40 → 36 (−4)").
 *
 * @example adjustPreview('40', '36') // 'No sistema 40 → 36 (−4)'
 */
export function adjustPreview(current: string, next: string): string {
  const diff = toMilli(next) - toMilli(current);
  const before = formatQuantity(current);
  const after = formatQuantity(next);
  if (diff === 0n) return `No sistema ${before} → ${after} (sem diferença)`;
  const abs = formatQuantity(fromMilli(diff < 0n ? -diff : diff));
  const sign = diff < 0n ? '−' : '+';
  return `No sistema ${before} → ${after} (${sign}${abs})`;
}
