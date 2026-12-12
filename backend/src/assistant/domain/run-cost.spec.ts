import { MODEL_PRICES } from '../constants/model-prices.js';
import type { TokenUsage } from '../contracts/token-usage.js';
import { runCostMicroUsd } from './run-cost.js';

const HAIKU = MODEL_PRICES['claude-haiku-5-5'];
const usage = (partial: Partial<TokenUsage>): TokenUsage => ({
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  ...partial,
});

describe('runCostMicroUsd', () => {
  it('soma os passos: US$ 0,10 por milhão de entrada e US$ 0,50 de saída (Haiku 5.5)', () => {
    const steps = [
      usage({ inputTokens: 3_000, outputTokens: 400 }),
      usage({ inputTokens: 1_000, outputTokens: 200 }),
    ];

    // 4000 × 0,10 + 600 × 0,50 = 400 + 300 micro-dólares.
    expect(runCostMicroUsd(HAIKU, steps)).toBe(700);
  });

  it('cache: leitura a 0,01 e escrita a 0,125 por milhão', () => {
    const step = usage({ cacheReadTokens: 10_000, cacheWriteTokens: 8_000 });

    expect(runCostMicroUsd(HAIKU, [step])).toBe(100 + 1_000);
  });

  it('passo com prompt acima de 100 mil tokens usa a tabela longa (0,50 / 2,50)', () => {
    const step = usage({
      inputTokens: 60_000,
      cacheReadTokens: 50_000,
      outputTokens: 1_000,
    });

    // 60000 × 0,50 + 50000 × 0,05 + 1000 × 2,50.
    expect(runCostMicroUsd(HAIKU, [step])).toBe(30_000 + 2_500 + 2_500);
  });

  it('arredonda para cima: nunca grava custo menor que o real', () => {
    expect(runCostMicroUsd(HAIKU, [usage({ inputTokens: 1 })])).toBe(1);
    expect(runCostMicroUsd(HAIKU, [])).toBe(0);
  });
});
