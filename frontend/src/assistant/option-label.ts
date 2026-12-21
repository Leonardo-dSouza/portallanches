// Rótulo e estado dos botões de período dos cartões. Os botões guardam datas absolutas (o refino refaz o mesmo
// período); o que tinha sentido relativo ("Esta semana") ganha as datas quando é de outro dia (risco 10).
import type { AnswerCard, AnswerOption } from '../api/assistant-card-types';
import { formatDayMonth } from '../history/date-keys';

const sameMonth = (a: string, b: string): boolean =>
  a.slice(0, 7) === b.slice(0, 7);

function rangeText(de: string, ate: string): string {
  const start = sameMonth(de, ate) ? de.slice(8, 10) : formatDayMonth(de);
  return `${start}–${formatDayMonth(ate)}`;
}

/**
 * Rótulo do botão: o gravado e, se é relativo e foi feito noutro dia, as datas que ele refaz de verdade.
 *
 * @example optionLabel(estaSemanaDe16, '2026-12-21') // 'Esta semana (14–16/12)'
 */
export function optionLabel(option: AnswerOption, today: string): string {
  if (option.kind !== 'period') return option.label;
  if (!option.relative || option.createdOn === today) return option.label;
  return `${option.label} (${rangeText(option.period.de, option.period.ate)})`;
}

type PeriodOption = Extract<AnswerOption, { kind: 'period' }>;

/** Série por mês não tem `period`: vale o mês da primeira e da última linha. */
function coversCard(option: PeriodOption, card: AnswerCard): boolean {
  const { de, ate } = option.period;
  if ('period' in card)
    return de === card.period.from && ate === card.period.to;
  if (card.kind !== 'monthly_sales' || card.rows.length === 0) return false;
  const first = card.rows[0].month;
  const last = card.rows[card.rows.length - 1].month;
  return de.slice(0, 7) === first && ate.slice(0, 7) === last;
}

/**
 * O botão de período que corresponde ao que o cartão mostra (fica apertado); nenhum, `null`.
 *
 * @example activePeriodId(cartaoDasUltimas4Semanas) // 'ultimas_4_semanas'
 */
export function activePeriodId(card: AnswerCard): string | null {
  const active = card.options.find(
    (option) => option.kind === 'period' && coversCard(option, card),
  );
  return active?.id ?? null;
}
