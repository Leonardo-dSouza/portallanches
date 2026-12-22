// Menu numerado de uma resposta, para canais sem botões. Só entra o que o clique refaz sozinho: período e "incluir".
import type { ChatMenuEntry } from '../assistant.api.js';
import type { AnswerCard, AnswerOption } from '../contracts/answer-parts.js';

/** Pedido do dono (2026-12-22): no máximo 3 opções de refino por resposta. */
export const MENU_LIMIT = 3;

/** Mostra a tabela que a resposta não trouxe. O id não existe entre as opções dos cartões. */
export const DETAILS_ENTRY: ChatMenuEntry = {
  label: 'Ver detalhes',
  cardIndex: 0,
  optionId: 'details',
};

type PeriodOption = Extract<AnswerOption, { kind: 'period' }>;

/** A série por mês não tem `period`: valem o primeiro e o último mês (mesma regra dos botões da aba). */
function coversCard(option: PeriodOption, card: AnswerCard): boolean {
  const { de, ate } = option.period;
  if ('period' in card) {
    return de === card.period.from && ate === card.period.to;
  }
  if (card.kind !== 'monthly_sales') return false;
  const first = card.rows.at(0)?.month;
  const last = card.rows.at(-1)?.month;
  return de.slice(0, 7) === first && ate.slice(0, 7) === last;
}

const isChoice = (option: AnswerOption, card: AnswerCard): boolean =>
  option.kind === 'include' ||
  (option.kind === 'period' && !coversCard(option, card));

/**
 * Opções da resposta na ordem dos números, seguindo de um cartão para o outro, até 3. O período que o cartão já
 * mostra sai.
 *
 * @example answerMenu([cartaoDaSemana])[0] // { label: 'Últimas 4 semanas', cardIndex: 0, optionId: 'ultimas_4_semanas' }
 */
export function answerMenu(cards: readonly AnswerCard[]): ChatMenuEntry[] {
  return cards
    .flatMap((card, cardIndex) =>
      card.options
        .filter((option) => isChoice(option, card))
        .map(({ label, id }) => ({ label, cardIndex, optionId: id })),
    )
    .slice(0, MENU_LIMIT);
}
