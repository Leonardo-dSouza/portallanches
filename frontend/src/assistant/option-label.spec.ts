import { describe, expect, it } from 'vitest';
import type { AnswerCard, AnswerOption } from '../api/assistant-card-types';
import {
  MONTHLY_CARD,
  PERIOD_OPTIONS,
  SALES_CARD,
  STOCK_CARD,
} from '../test-support/fake-assistant-cards';
import { activePeriodId, optionLabel } from './option-label';

const [thisWeek, fourWeeks, december, november, custom] = PERIOD_OPTIONS;

describe('optionLabel', () => {
  it('no dia em que o cartão foi feito, o rótulo fica como está', () => {
    expect(optionLabel(thisWeek, '2026-12-16')).toBe('Esta semana');
    expect(optionLabel(custom, '2026-12-16')).toBe('Outro período…');
  });

  it('botão relativo de outro dia ganha as datas que ele refaz', () => {
    expect(optionLabel(thisWeek, '2026-12-21')).toBe('Esta semana (14–16/12)');
    expect(optionLabel(fourWeeks, '2026-12-17')).toBe(
      'Últimas 4 semanas (19/11–16/12)',
    );
    expect(optionLabel(december, '2027-01-02')).toBe('Dezembro (01–16/12)');
  });

  it('mês fechado não muda de sentido: fica sem datas', () => {
    expect(optionLabel(november, '2027-03-01')).toBe('Novembro');
  });
});

describe('activePeriodId', () => {
  it('o botão com as datas do cartão', () => {
    expect(activePeriodId(SALES_CARD)).toBe('ultimas_4_semanas');
  });

  it('série por mês: o intervalo que cobre do primeiro ao último mês', () => {
    const threeMonths: AnswerOption = {
      id: 'ultimos_3_meses',
      kind: 'period',
      label: 'Últimos 3 meses',
      period: { de: '2026-10-01', ate: '2026-12-16' },
      relative: true,
      createdOn: '2026-12-16',
    };
    const twoMonths: AnswerOption = {
      ...threeMonths,
      id: 'ultimos_2',
      period: { de: '2026-10-01', ate: '2026-11-30' },
    };
    const card = {
      ...MONTHLY_CARD,
      options: [threeMonths, twoMonths],
    } as AnswerCard;

    expect(activePeriodId(card)).toBe('ultimos_2');
  });

  it('cartão sem período (estoque, conta): nenhum', () => {
    expect(
      activePeriodId({ ...STOCK_CARD, options: PERIOD_OPTIONS }),
    ).toBeNull();
  });
});
