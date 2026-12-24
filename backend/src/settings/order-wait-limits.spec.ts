import {
  DEFAULT_ORDER_WAIT_LIMITS,
  parseOrderWaitLimits,
  readStoredOrderWaitLimits,
} from './order-wait-limits.js';

describe('parseOrderWaitLimits', () => {
  it('aceita os dois limites em minutos', () => {
    const limits = { slowMinutes: 25, lateMinutes: 40 };
    expect(parseOrderWaitLimits(limits)).toEqual(limits);
  });

  it('aceita as pontas: 1 e 240', () => {
    const limits = { slowMinutes: 1, lateMinutes: 240 };
    expect(parseOrderWaitLimits(limits)).toEqual(limits);
  });

  it.each([0, 241, 1.5, '30', null])(
    'recusa %j em qualquer um dos dois, dizendo o esperado',
    (minutes) => {
      expect(() =>
        parseOrderWaitLimits({ slowMinutes: minutes, lateMinutes: 50 }),
      ).toThrow(/slowMinutes.*1 a 240/);
      expect(() =>
        parseOrderWaitLimits({ slowMinutes: 30, lateMinutes: minutes }),
      ).toThrow(/lateMinutes.*1 a 240/);
    },
  );

  it('recusa demorando igual ou maior que atrasado', () => {
    expect(() =>
      parseOrderWaitLimits({ slowMinutes: 50, lateMinutes: 50 }),
    ).toThrow(/50.*menor que/);
    expect(() =>
      parseOrderWaitLimits({ slowMinutes: 60, lateMinutes: 50 }),
    ).toThrow(/60.*menor que/);
  });
});

describe('readStoredOrderWaitLimits', () => {
  it('sem valor ou estragado: 30 e 50', () => {
    expect(DEFAULT_ORDER_WAIT_LIMITS).toEqual({
      slowMinutes: 30,
      lateMinutes: 50,
    });
    for (const stored of [null, '{estragado', '{"slowMinutes":30}'])
      expect(readStoredOrderWaitLimits(stored)).toEqual(
        DEFAULT_ORDER_WAIT_LIMITS,
      );
  });

  it('lê o que foi gravado', () => {
    const limits = { slowMinutes: 25, lateMinutes: 40 };
    expect(readStoredOrderWaitLimits(JSON.stringify(limits))).toEqual(limits);
  });
});
