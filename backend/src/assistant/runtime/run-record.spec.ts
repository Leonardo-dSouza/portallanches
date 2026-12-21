import { MODEL_PRICES } from '../constants/model-prices.js';
import type { RunResult } from './assistant-runner.js';
import { finishedRunOf } from './run-record.js';

const usage = {
  inputTokens: 1000,
  outputTokens: 200,
  cacheReadTokens: 3000,
  cacheWriteTokens: 500,
};
const timing = {
  durationMs: 1234,
  finishedAt: new Date('2026-12-11T22:00:00Z'),
};
const trace = {
  usages: [usage, usage],
  toolCalls: [{ name: 'get_fiado_totals', input: {}, outcome: 'ok' as const }],
  steps: [],
};

describe('finishedRunOf', () => {
  it('soma os tokens por tipo e calcula o custo pelo preço do modelo', () => {
    const result: RunResult = {
      status: 'COMPLETED',
      answer: {
        text: 'ok',
        originalText: null,
        sources: [],
        cards: [],
        unverified: [],
      },
      trace,
    };

    const run = finishedRunOf(result, MODEL_PRICES['claude-haiku-5-5'], timing);

    // Por passo: 1000×0,1 + 200×0,5 + 3000×0,01 + 500×0,125 = 292,5 micro-dólares.
    expect(run).toEqual({
      status: 'COMPLETED',
      stepCount: 2,
      toolCalls: trace.toolCalls,
      inputTokens: 3000,
      outputTokens: 400,
      cachedTokens: 6000,
      costMicroUsd: 585,
      errorCode: null,
      unverifiedCount: 0,
      ...timing,
    });
  });

  it('conta os valores marcados como não conferidos', () => {
    const result: RunResult = {
      status: 'COMPLETED',
      answer: {
        text: 'R$ 1,00 e R$ 2,00',
        originalText: null,
        sources: [],
        cards: [],
        unverified: ['R$ 1,00', 'R$ 2,00'],
      },
      trace,
    };

    expect(finishedRunOf(result, undefined, timing).unverifiedCount).toBe(2);
  });

  it('falha guarda o código; modelo fora da tabela custa 0', () => {
    const result: RunResult = {
      status: 'FAILED',
      code: 'PROVIDER_LIMIT',
      detail: 'status=429',
      trace,
    };

    const run = finishedRunOf(result, undefined, timing);

    expect(run).toMatchObject({
      status: 'FAILED',
      errorCode: 'PROVIDER_LIMIT',
      costMicroUsd: 0,
    });
  });
});
