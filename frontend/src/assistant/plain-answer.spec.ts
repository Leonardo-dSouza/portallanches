import { describe, expect, it } from 'vitest';
import { plainAnswer } from './plain-answer';

describe('plainAnswer', () => {
  it('tira os pares de negrito, com asteriscos ou sublinhados', () => {
    expect(
      plainAnswer('O pior é o **X Burguer** (R$ 17,00) e depois o __X Egg__.'),
    ).toBe('O pior é o X Burguer (R$ 17,00) e depois o X Egg.');
  });

  it('negrito ainda sem par, enquanto o texto chega, fica como está', () => {
    expect(plainAnswer('O pior é o **X Bur')).toBe('O pior é o **X Bur');
  });

  it('asterisco solto e lista com hífen não mudam', () => {
    const text = 'Taxa de 5 * 2 entregas\n- Sábado: 17\n- Domingo: 17';

    expect(plainAnswer(text)).toBe(text);
  });
});
