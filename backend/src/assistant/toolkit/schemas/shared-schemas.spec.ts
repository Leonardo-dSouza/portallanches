import { periodSchema } from './shared-schemas.js';

describe('periodSchema', () => {
  it.each([
    { preset: 'desde_o_inicio' },
    { mes: 11 },
    { mes: 1, ano: 2027 },
    { de: '2026-10-01', ate: '2026-10-31' },
  ])('aceita %j', (input) => {
    expect(periodSchema.safeParse(input).success).toBe(true);
  });

  it('mês fora de 1 a 12 é erro com o valor recebido', () => {
    const parsed = periodSchema.safeParse({ mes: 13 });
    expect(parsed.error?.issues[0]?.message).toContain('13');
  });
});
