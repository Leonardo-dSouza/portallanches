// Preço por modelo em US$ por milhão de tokens (= micro-dólares por token). Fonte: tabela do skill claude-api
// de 03/11/2026 (Haiku 5.5: US$ 0,10 / 0,50 até 100 mil tokens de prompt, 0,50 / 2,50 acima; cache: leitura
// 0,1x e escrita 1,25x da entrada, TTL de 5 min). Conferir no Console antes de mudar de modelo.

export type TokenPrices = {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
};

export type ModelPricing = {
  base: TokenPrices;
  /** Preço do passo inteiro quando o prompt (entrada + cache) passa de `aboveTokens`. */
  longPrompt?: { aboveTokens: number; prices: TokenPrices };
};

export const MODEL_PRICES: Record<string, ModelPricing> = {
  'claude-haiku-5-5': {
    base: { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
    longPrompt: {
      aboveTokens: 100_000,
      prices: { input: 0.5, output: 2.5, cacheRead: 0.05, cacheWrite: 0.625 },
    },
  },
};
