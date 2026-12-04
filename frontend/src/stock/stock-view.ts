import { formatQuantity } from '../api/quantity';
import type { StockItem } from '../api/types';
import { formatDate, formatDayMonth, parseDateKey } from '../history/date-keys';

export type AlertTone = 'danger' | 'warning';

export interface StockAlert {
  label: string;
  tone: AlertTone;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function toMilli(quantity: string): bigint {
  const [integerPart, decimals = ''] = quantity.split('.');
  return (
    BigInt(integerPart) * 1000n + BigInt(decimals.padEnd(3, '0').slice(0, 3))
  );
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
