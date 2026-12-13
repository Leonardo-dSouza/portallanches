import { readEvalOptions } from './eval-options.js';

describe('readEvalOptions', () => {
  it('sem argumentos roda todas com o teto padrão de US$ 0,25', () => {
    expect(readEvalOptions([], 20)).toEqual({
      only: null,
      capMicroUsd: 250_000,
      pauseMs: 2_000,
    });
  });

  it('lê as perguntas escolhidas e o teto', () => {
    const options = readEvalOptions(['--so', '1, 4', '--teto-usd', '0.05'], 20);
    expect(options).toMatchObject({ only: [1, 4], capMicroUsd: 50_000 });
  });

  it('recusa pergunta fora da lista, dizendo o valor e o formato', () => {
    expect(() => readEvalOptions(['--so', '0,21'], 20)).toThrow(
      '--so "0,21": use números de 1 a 20 separados por vírgula',
    );
  });

  it('recusa teto acima de US$ 1, para uma rodada não comer o crédito do mês', () => {
    expect(() => readEvalOptions(['--teto-usd', '5'], 20)).toThrow(
      '--teto-usd "5": use um valor entre 0 e 1 (ex.: 0.25)',
    );
  });
});
