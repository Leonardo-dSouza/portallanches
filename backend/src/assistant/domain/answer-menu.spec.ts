import type { AnswerCard, AnswerOption } from '../contracts/answer-parts.js';
import { MENU_LIMIT, answerMenu } from './answer-menu.js';
import {
  COCA_LATA,
  DOCE_COCADA,
  MONTHLY_SALES_CARD,
  PRODUCT_SALES_CARD,
} from './answer-cards.fixture.js';
import {
  includeOption,
  monthlyOptions,
  periodOptions,
  rememberAliasOption,
  suggestionOptions,
} from './refine-options.js';

const TODAY = '2026-12-20';
const THIS_WEEK = {
  from: '2026-12-14',
  to: TODAY,
  label: 'esta semana',
  clamped: false,
};

const salesCard = (options: (AnswerOption | null)[]): AnswerCard => ({
  ...PRODUCT_SALES_CARD,
  period: THIS_WEEK,
  v: 1,
  options: options.filter((option) => option !== null),
  source: null,
});

const labels = (cards: AnswerCard[]) =>
  answerMenu(cards).map((entry) => entry.label);

describe('answerMenu', () => {
  it('tira o período do cartão e o "Outro período…"', () => {
    expect(labels([salesCard(periodOptions(TODAY))])).toEqual([
      'Últimas 4 semanas',
      'Dezembro',
      'Novembro',
    ]);
  });

  it('segue de um cartão para o outro, guardando o cartão de cada opção', () => {
    const week = salesCard(periodOptions(TODAY));
    const cocas = salesCard([includeOption([DOCE_COCADA], [COCA_LATA.id])]);

    expect(answerMenu([cocas, week])).toMatchObject([
      { cardIndex: 0, optionId: 'include' },
      { cardIndex: 1 },
      { cardIndex: 1 },
    ]);
    expect(answerMenu([salesCard([]), cocas]).at(-1)).toEqual({
      label: 'Incluir Doce Cocada',
      cardIndex: 1,
      optionId: 'include',
    });
  });

  it('para em 3 opções', () => {
    const items = Array.from({ length: 12 }, (_, index) => ({
      ...COCA_LATA,
      id: index + 1,
    }));

    expect(MENU_LIMIT).toBe(3);
    expect(answerMenu([salesCard(suggestionOptions(items))])).toHaveLength(3);
  });

  it('"Lembrar que …" não entra', () => {
    const remember = rememberAliasOption('coca', [COCA_LATA], 'PRODUCT');

    expect(answerMenu([salesCard([remember])])).toEqual([]);
  });

  it('série por mês: tira o intervalo que cobre o primeiro e o último mês', () => {
    const [october, november] = MONTHLY_SALES_CARD.rows;
    const card: AnswerCard = {
      ...MONTHLY_SALES_CARD,
      rows: [october, november, { ...november, month: '2026-12' }],
      v: 1,
      options: monthlyOptions(TODAY, '2026-09-12'),
      source: null,
    };

    expect(labels([card])).toEqual(['Últimos 6 meses', 'Desde o início']);
  });

  it('série por mês vazia mostra todas as opções', () => {
    const card: AnswerCard = {
      ...MONTHLY_SALES_CARD,
      rows: [],
      v: 1,
      options: monthlyOptions(TODAY, null),
      source: null,
    };

    expect(labels([card])).toEqual(['Últimos 3 meses', 'Últimos 6 meses']);
  });
});
