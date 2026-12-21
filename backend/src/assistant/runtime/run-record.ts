import type { ModelPricing } from '../constants/model-prices.js';
import type { FinishedRun } from '../contracts/assistant-run.js';
import { runCostMicroUsd } from '../domain/run-cost.js';
import type { RunResult } from './assistant-runner.js';

export type RunTiming = { durationMs: number; finishedAt: Date };

/**
 * Resultado do runner → fecho do registro (`assistant_runs`): tokens somados por tipo, custo pelo preço do
 * modelo (0 se o modelo não está na tabela) e as chamadas sem resultado.
 *
 * @example finishedRunOf(result, MODEL_PRICES['claude-haiku-5-5'], timing).costMicroUsd // 700
 */
export function finishedRunOf(
  result: RunResult,
  pricing: ModelPricing | undefined,
  timing: RunTiming,
): FinishedRun {
  const { usages, toolCalls } = result.trace;
  const sum = (pick: (usage: (typeof usages)[number]) => number) =>
    usages.reduce((total, usage) => total + pick(usage), 0);
  return {
    status: result.status,
    stepCount: usages.length,
    toolCalls,
    inputTokens: sum((usage) => usage.inputTokens + usage.cacheWriteTokens),
    outputTokens: sum((usage) => usage.outputTokens),
    cachedTokens: sum((usage) => usage.cacheReadTokens),
    costMicroUsd: pricing ? runCostMicroUsd(pricing, usages) : 0,
    errorCode: result.status === 'FAILED' ? result.code : null,
    unverifiedCount:
      result.status === 'FAILED' ? 0 : result.answer.unverified.length,
    ...timing,
  };
}
