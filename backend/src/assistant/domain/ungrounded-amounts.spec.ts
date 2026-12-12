import { ungroundedAmounts } from './ungrounded-amounts.js';

const fromTools = (...toolOutputs: unknown[]) => ({ toolOutputs, texts: [] });

describe('ungroundedAmounts', () => {
  it('texto sem R$: nada a conferir', () => {
    expect(ungroundedAmounts('Venda mais X-Bacon.', fromTools())).toEqual([]);
  });

  it('"R$ 333.666,01" bate com o valor exato da ferramenta; centavo inventado não', () => {
    const answer = 'Faturamento de R$ 333.666,01 no mês.';

    expect(
      ungroundedAmounts(answer, fromTools({ revenue: 333666.01 })),
    ).toEqual([]);
    expect(ungroundedAmounts(answer, fromTools({ revenue: 333666 }))).toEqual([
      'R$ 333.666,01',
    ]);
  });

  it('"R$ 2 mi" e "R$ 2,3 milhões" valem se a ferramenta arredonda para isso', () => {
    const tools = fromTools({ year: 1_987_654.32, other: 2_340_000 });

    expect(ungroundedAmounts('R$ 2 mi e R$ 2,3 milhões', tools)).toEqual([]);
  });

  it('abreviado não aceita truncar: 2,6 mi não vira "R$ 2 mi"', () => {
    expect(ungroundedAmounts('R$ 2 mi', fromTools(2_600_000))).toEqual([
      'R$ 2 mi',
    ]);
  });

  it('"R$ 15 mil" vale para 15.200; sem centavos aceita arredondar ou cortar', () => {
    const tools = fromTools({ a: 15_200, b: 1234.56 });

    expect(ungroundedAmounts('R$ 15 mil, R$ 1.234 ou R$ 1.235', tools)).toEqual(
      [],
    );
  });

  it('valor que veio da pergunta ou da conversa vale', () => {
    const evidence = {
      toolOutputs: [],
      texts: [
        'E se eu vender o X-Bacon a R$ 32,00?',
        'Antes você gastou 1.500 reais',
      ],
    };

    expect(ungroundedAmounts('A R$ 32,00, com R$ 1.500', evidence)).toEqual([]);
  });

  it('lê decimais em texto e em objetos e listas aninhados da ferramenta', () => {
    const tools = fromTools({
      items: [{ unitCost: '36.9000' }, { price: 12.5 }],
    });

    expect(
      ungroundedAmounts('Custa R$ 36,90. Vende a R$ 12.50.', tools),
    ).toEqual([]);
  });

  it('devolve só os valores sem fonte, inclusive negativo', () => {
    const answer = 'Saldo -R$ 5,00, margem R$ 48,50 e lucro R$ 7,00';

    expect(
      ungroundedAmounts(answer, fromTools({ balance: -5, profit: 7 })),
    ).toEqual(['R$ 48,50']);
  });

  it('"mínimo" depois do número não é escala: "R$ 30 mínimo" é R$ 30', () => {
    expect(ungroundedAmounts('pedido R$ 30 mínimo', fromTools(30))).toEqual([]);
  });
});
