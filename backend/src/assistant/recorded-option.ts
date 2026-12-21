import { refineRejection } from './assistant-errors.js';
import type { AnswerCard, AnswerOption } from './contracts/answer-parts.js';
import type { StoredAnswer } from './contracts/conversation.js';
import type { OptionClick } from './refine-input.js';

/**
 * Cartão gravado na resposta pelo índice; fora da lista é 422 com os índices que valem.
 *
 * @example recordedCard(answer, 0).kind // 'product_sales'
 */
export function recordedCard(
  answer: StoredAnswer,
  cardIndex: number,
): AnswerCard {
  const card = answer.cards.at(cardIndex);
  if (card) return card;
  const valid = answer.cards.map((_card, index) => index).join(', ');
  throw refineRejection(
    `Cartão ${cardIndex} não existe na mensagem ${answer.id}: esperado um de [${valid}]`,
  );
}

function optionOf(card: AnswerCard, click: OptionClick): AnswerOption {
  const option = card.options.find((item) => item.id === click.optionId);
  if (option) return option;
  const valid = card.options.map((item) => item.id).join(', ');
  throw refineRejection(
    `Opção "${click.optionId}" não existe no cartão ${click.cardIndex}: esperado uma de [${valid}]`,
  );
}

/**
 * Cartão e opção gravados na resposta (o clique nunca traz rótulo, período ou ids: tudo sai do que foi gravado).
 * Cartão ou opção que não existe é 422 com o que veio e o que vale. Refino e apelido conferem igual.
 *
 * @example recordedOption(answer, { cardIndex: 0, optionId: 'mes-2026-11' }).option.label // 'Novembro'
 */
export function recordedOption(
  answer: StoredAnswer,
  click: OptionClick,
): { card: AnswerCard; option: AnswerOption } {
  const card = recordedCard(answer, click.cardIndex);
  return { card, option: optionOf(card, click) };
}
