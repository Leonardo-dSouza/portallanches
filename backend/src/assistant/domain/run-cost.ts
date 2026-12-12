import type { ModelPricing, TokenPrices } from '../constants/model-prices.js';
import type { TokenUsage } from '../contracts/token-usage.js';

const promptTokens = (usage: TokenUsage): number =>
  usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens;

function pricesFor(pricing: ModelPricing, usage: TokenUsage): TokenPrices {
  const long = pricing.longPrompt;
  return long && promptTokens(usage) > long.aboveTokens
    ? long.prices
    : pricing.base;
}

function stepCost(pricing: ModelPricing, usage: TokenUsage): number {
  const prices = pricesFor(pricing, usage);
  return (
    usage.inputTokens * prices.input +
    usage.outputTokens * prices.output +
    usage.cacheReadTokens * prices.cacheRead +
    usage.cacheWriteTokens * prices.cacheWrite
  );
}

/**
 * Custo de uma resposta em micro-dólares: soma dos passos, cada um na sua faixa de preço, arredondado
 * para cima (o registro nunca mostra menos do que o Console vai cobrar).
 *
 * @example runCostMicroUsd(MODEL_PRICES['claude-haiku-5-5'], [usage]) // 700
 */
export function runCostMicroUsd(
  pricing: ModelPricing,
  steps: readonly TokenUsage[],
): number {
  const total = steps.reduce((sum, usage) => sum + stepCost(pricing, usage), 0);
  // O épsilon evita cobrar 1 a mais por ruído de ponto flutuante (700,0000001 → 700).
  return Math.max(0, Math.ceil(total - 1e-9));
}
