import { parseOrderWaitForm } from './order-wait-values';

describe('parseOrderWaitForm', () => {
  it('dois números inteiros, o amarelo antes do vermelho', () => {
    expect(parseOrderWaitForm({ slow: ' 25 ', late: '45' })).toEqual({
      ok: true,
      value: { slowMinutes: 25, lateMinutes: 45 },
    });
  });

  it.each(['', 'abc', '2,5', '0', '241'])(
    '"%s" no amarelo avisa com o recebido e o esperado',
    (slow) => {
      expect(parseOrderWaitForm({ slow, late: '50' })).toEqual({
        ok: false,
        error: `Amarelo inválido: recebido "${slow}", esperado número inteiro de 1 a 240`,
      });
    },
  );

  it('o vermelho também é conferido', () => {
    expect(parseOrderWaitForm({ slow: '30', late: '' })).toMatchObject({
      ok: false,
      error: expect.stringContaining('Vermelho inválido'),
    });
  });

  it.each(['30', '50'])('amarelo %s com vermelho 30 avisa a ordem', (slow) => {
    expect(parseOrderWaitForm({ slow, late: '30' })).toEqual({
      ok: false,
      error: `Limites inválidos: recebido amarelo ${slow} e vermelho 30, esperado amarelo menor que vermelho`,
    });
  });
});
