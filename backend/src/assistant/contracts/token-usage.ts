/** Tokens de um passo (uma chamada ao modelo), já separados como o provedor cobra. */
export type TokenUsage = {
  /** Entrada sem cache. */
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
};
