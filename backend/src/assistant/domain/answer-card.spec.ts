import { answerCardOf } from './answer-card.js';
import { STOCK_CARD } from './answer-cards.fixture.js';

describe('answerCardOf', () => {
  it('põe a versão, as opções e o passo de origem no corpo do cartão', () => {
    const card = answerCardOf(
      { body: STOCK_CARD, options: [] },
      { runId: 7, stepIndex: 2 },
    );

    expect(card).toEqual({
      ...STOCK_CARD,
      v: 1,
      options: [],
      source: { runId: 7, stepIndex: 2 },
    });
  });
});
