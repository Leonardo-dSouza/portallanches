// Texto de reserva de um cartão que a tela não conhece (kind ou versão nova): espelha o `cardText` do backend
// só nos campos comuns, cabeçalho do período e uma linha por item, para nada sumir da conversa.
import type { PeriodLabel } from '../../api/assistant-card-types';
import { periodDates } from './card-format';

/** O mínimo que todo cartão tem; o resto é desconhecido. */
export interface UnknownCard {
  kind: string;
  period?: PeriodLabel;
  rows?: unknown[];
}

const SEP = ' — ';

const isShown = ([key, value]: [string, unknown]): boolean =>
  key !== 'id' &&
  !key.endsWith('Id') &&
  (typeof value === 'string' || typeof value === 'number');

function rowText(row: unknown): string {
  if (typeof row !== 'object' || row === null) return String(row);
  return Object.entries(row)
    .filter(isShown)
    .map(([, value]) => String(value))
    .join(SEP);
}

/**
 * Período e linhas em texto puro; sem nada disso, o nome do tipo de cartão.
 *
 * @example fallbackCardText({ kind: 'novo', rows: [{ name: 'Pão', total: 12 }] }) // 'Pão — 12'
 */
export function fallbackCardText(card: UnknownCard): string {
  const header =
    card.period && `${card.period.label} (${periodDates(card.period)})`;
  const lines = [header, ...(card.rows ?? []).map(rowText)].filter(Boolean);
  return lines.length > 0 ? lines.join('\n') : `Cartão "${card.kind}"`;
}
