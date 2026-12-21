import { BadRequestException } from '@nestjs/common';
import { parseAliasBody, parseRefineBody } from './refine-input.js';

describe('parseRefineBody', () => {
  it('aceita cartão e opção, com o período só quando vem', () => {
    expect(parseRefineBody({ cardIndex: 0, optionId: 'mes-2026-11' })).toEqual({
      cardIndex: 0,
      optionId: 'mes-2026-11',
    });
    expect(
      parseRefineBody({
        cardIndex: 1,
        optionId: 'custom',
        periodo: { de: '2026-11-05', ate: '2026-11-18' },
      }),
    ).toEqual({
      cardIndex: 1,
      optionId: 'custom',
      periodo: { de: '2026-11-05', ate: '2026-11-18' },
    });
  });

  it.each([
    [{ cardIndex: -1, optionId: 'a' }, 'cardIndex'],
    [{ cardIndex: 0.5, optionId: 'a' }, 'cardIndex'],
    [{ cardIndex: 0, optionId: '' }, 'optionId'],
    [{ cardIndex: 0, optionId: 3 }, 'optionId'],
    [{ cardIndex: 0, optionId: 'custom', periodo: 'novembro' }, 'periodo'],
    [
      {
        cardIndex: 0,
        optionId: 'custom',
        periodo: { de: '2026-13-01', ate: '2026-12-01' },
      },
      '2026-13-01',
    ],
    [
      {
        cardIndex: 0,
        optionId: 'custom',
        periodo: { de: '2025-01-01', ate: '2026-12-01' },
      },
      'no máximo 366 dias',
    ],
    [[], 'objeto JSON'],
  ])('recusa %j com 400 dizendo o que veio (%s)', (body, shown) => {
    expect(() => parseRefineBody(body)).toThrow(BadRequestException);
    expect(() => parseRefineBody(body)).toThrow(shown);
  });
});

describe('parseAliasBody', () => {
  it('mensagem, cartão e opção', () => {
    expect(
      parseAliasBody({ messageId: 42, cardIndex: 0, optionId: 'remember' }),
    ).toEqual({ messageId: 42, cardIndex: 0, optionId: 'remember' });
  });

  it.each([
    [{ cardIndex: 0, optionId: 'remember' }, 'messageId'],
    [{ messageId: 0, cardIndex: 0, optionId: 'remember' }, 'messageId'],
    [{ messageId: 4, optionId: 'remember' }, 'cardIndex'],
  ])('recusa %j com 400 (%s)', (body, field) => {
    expect(() => parseAliasBody(body)).toThrow(BadRequestException);
    expect(() => parseAliasBody(body)).toThrow(field);
  });
});
