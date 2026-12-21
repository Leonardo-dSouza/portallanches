import { salesByMonthInput } from './sales-schemas.js';

describe('salesByMonthInput', () => {
  it('mês fora de AAAA-MM: erro com o que veio', () => {
    const parsed = salesByMonthInput.safeParse({ deMes: '2026-13' });

    expect(parsed.error?.issues[0].message).toBe(
      'Mês 2026-13 fora do formato: esperado AAAA-MM',
    );
  });

  it('tudo opcional: vazio vale (últimos 6 meses)', () => {
    expect(salesByMonthInput.safeParse({}).success).toBe(true);
    expect(
      salesByMonthInput.safeParse({ desdeOInicio: true, ateMes: '2026-11' })
        .success,
    ).toBe(true);
  });
});
