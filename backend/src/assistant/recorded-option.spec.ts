import { UnprocessableEntityException } from '@nestjs/common';
import type { AnswerCard } from './contracts/answer-parts.js';
import type { StoredAnswer } from './contracts/conversation.js';
import { STOCK_CARD } from './domain/answer-cards.fixture.js';
import { periodOptions } from './domain/refine-options.js';
import { recordedOption } from './recorded-option.js';

const CARD: AnswerCard = {
  ...STOCK_CARD,
  v: 1,
  options: periodOptions('2026-12-16'),
  source: null,
};
const ANSWER: StoredAnswer = {
  id: 42,
  conversationId: 3,
  content: 'Estoque',
  cards: [CARD],
  unverified: [],
  runId: 7,
};

describe('recordedOption', () => {
  it('cartão e opção gravados na mensagem', () => {
    const { card, option } = recordedOption(ANSWER, {
      cardIndex: 0,
      optionId: 'mes-2026-11',
    });

    expect(card).toBe(CARD);
    expect(option).toMatchObject({ kind: 'period', label: 'Novembro' });
  });

  it.each([
    [
      { cardIndex: 1, optionId: 'esta_semana' },
      'Cartão 1 não existe na mensagem 42: esperado um de [0]',
    ],
    [
      { cardIndex: 0, optionId: 'ontem' },
      'Opção "ontem" não existe no cartão 0: esperado uma de [esta_semana, ultimas_4_semanas, mes-2026-12, mes-2026-11, custom]',
    ],
  ])('%j: 422 com o que veio e o que vale', (click, message) => {
    expect(() => recordedOption(ANSWER, click)).toThrow(
      UnprocessableEntityException,
    );
    expect(() => recordedOption(ANSWER, click)).toThrow(message);
  });
});
