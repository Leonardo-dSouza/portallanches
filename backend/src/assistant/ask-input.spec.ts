import { BadRequestException } from '@nestjs/common';
import { parseQuestion, QUESTION_MAX_LENGTH } from './ask-input.js';

describe('parseQuestion', () => {
  it('apara e aceita quebra de linha e tab no meio', () => {
    expect(parseQuestion({ text: '  quanto pão\n\tpedir? ' })).toBe(
      'quanto pão\n\tpedir?',
    );
  });

  it.each([
    [{ text: '' }, '0 caracteres'],
    [
      { text: 'x'.repeat(QUESTION_MAX_LENGTH + 1) },
      `${QUESTION_MAX_LENGTH + 1} caracteres`,
    ],
    [{ text: 42 }, 'number'],
    [{ text: 'oi\u0007' }, 'caractere de controle'],
  ])('recusa %j (%s)', (body, received) => {
    expect(() => parseQuestion(body)).toThrow(BadRequestException);
    expect(() => parseQuestion(body)).toThrow(received);
  });

  it('a mensagem de erro não repete a pergunta', () => {
    const secret = 'segredo '.repeat(200);

    expect(() => parseQuestion({ text: secret })).toThrow(/^(?!.*segredo)/s);
  });
});
