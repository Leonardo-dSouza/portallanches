import { MODEL_PRICES } from '../../src/assistant/constants/model-prices.js';
import type { RunResult } from '../../src/assistant/runtime/assistant-runner.js';
import {
  formatUsd,
  gradeTools,
  outcomeLines,
  sumUsage,
  toOutcome,
  type EvalOutcome,
} from './eval-report.js';

const HAIKU = MODEL_PRICES['claude-haiku-5-5'];

const STEP = {
  inputTokens: 1_000,
  outputTokens: 200,
  cacheReadTokens: 4_000,
  cacheWriteTokens: 0,
};

const TRACE = {
  usages: [STEP, STEP],
  toolCalls: [
    { name: 'find_supply', input: { busca: 'pão' }, outcome: 'ok' as const },
    { name: 'forecast_supply_order', input: {}, outcome: 'ok' as const },
  ],
  steps: [],
};

const COMPLETED: RunResult = {
  status: 'COMPLETED',
  answer: {
    text: 'Peça 40 pães.',
    originalText: null,
    sources: [],
    cards: [],
    unverified: [],
  },
  trace: TRACE,
};

describe('gradeTools', () => {
  it('passa quando todas as esperadas foram chamadas, mesmo com outras a mais', () => {
    expect(
      gradeTools(['find_supply'], ['find_supply', 'get_stock_status']),
    ).toEqual({
      ok: true,
      missing: [],
      unexpected: [],
    });
  });

  it('aponta a que faltou', () => {
    expect(
      gradeTools(['find_supply', 'get_supply_prices'], ['find_supply']),
    ).toEqual({
      ok: false,
      missing: ['get_supply_prices'],
      unexpected: [],
    });
  });

  it('com lista vazia reprova qualquer chamada, sem repetir nomes', () => {
    const grade = gradeTools([], ['get_product_costs', 'get_product_costs']);
    expect(grade).toEqual({
      ok: false,
      missing: [],
      unexpected: ['get_product_costs'],
    });
  });

  it('com nulo aceita qualquer chamada', () => {
    expect(gradeTools(null, ['get_fiado_totals']).ok).toBe(true);
  });
});

describe('sumUsage e formatUsd', () => {
  it('soma os tokens de todos os passos', () => {
    expect(sumUsage([STEP, STEP])).toEqual({
      inputTokens: 2_000,
      outputTokens: 400,
      cacheReadTokens: 8_000,
      cacheWriteTokens: 0,
    });
  });

  it('mostra micro-dólares com 4 casas', () => {
    expect(formatUsd(12_345)).toBe('US$ 0.0123');
  });
});

describe('toOutcome', () => {
  it('leva resposta, ferramentas, tokens e o custo da mesma conta do registro', () => {
    const outcome = toOutcome(COMPLETED, HAIKU, {
      cards: 1,
      durationMs: 4_200,
    });
    // Por passo: 1000 × 0,1 + 200 × 0,5 + 4000 × 0,01 = 240 micro-dólares; dois passos = 480.
    expect(outcome).toMatchObject({
      status: 'COMPLETED',
      tools: ['find_supply', 'forecast_supply_order'],
      text: 'Peça 40 pães.',
      errorCode: null,
      cards: 1,
      costMicroUsd: 480,
    });
  });

  it('leva os valores marcados como não conferidos', () => {
    const marked: RunResult = {
      ...COMPLETED,
      answer: { ...COMPLETED.answer, unverified: ['R$ 878,00'] },
    };
    const outcome = toOutcome(marked, HAIKU, { cards: 0, durationMs: 1 });
    expect(outcome.unverified).toEqual(['R$ 878,00']);
  });

  it('numa falha guarda o código e o custo do que já foi gasto', () => {
    const failed: RunResult = {
      status: 'FAILED',
      code: 'PROVIDER_LIMIT',
      detail: 'status=429',
      trace: { usages: [STEP], toolCalls: [], steps: [] },
    };
    const outcome = toOutcome(failed, HAIKU, { cards: 0, durationMs: 900 });
    expect(outcome).toMatchObject({
      text: '',
      errorCode: 'PROVIDER_LIMIT',
      errorDetail: 'status=429',
      costMicroUsd: 240,
    });
  });
});

describe('outcomeLines', () => {
  const question = {
    question: 'Quanto pão de hambúrguer pedir para sexta?',
    expectTools: ['find_supply', 'forecast_supply_order'],
    check: 'explica a conta',
  };

  it('imprime pergunta, chamadas, nota, o que conferir, resposta e custo', () => {
    const outcome = toOutcome(COMPLETED, HAIKU, {
      cards: 1,
      durationMs: 4_200,
    });
    expect(outcomeLines(3, question, outcome)).toEqual([
      '[3] Quanto pão de hambúrguer pedir para sexta?',
      'chamadas: find_supply → forecast_supply_order (+1 cartão)',
      'ferramentas: ok',
      'conferir: explica a conta',
      'resposta: Peça 40 pães.',
      'tokens: entrada 2000, saída 400, cache lido 8000, cache escrito 0; US$ 0.0005; 4.2 s',
    ]);
  });

  it('mostra o texto original quando a resposta foi trocada pelo aviso', () => {
    const replaced: EvalOutcome = {
      ...toOutcome(COMPLETED, HAIKU, { cards: 0, durationMs: 1_000 }),
      status: 'REPLACED',
      text: 'Não consegui conferir...',
      originalText: 'Você vendeu R$ 999,99.',
    };
    const lines = outcomeLines(1, question, replaced);
    expect(lines).toContain(
      'TROCADA pelo aviso; o modelo tinha escrito: Você vendeu R$ 999,99.',
    );
  });

  it('mostra os valores não conferidos logo depois da resposta', () => {
    const marked: RunResult = {
      ...COMPLETED,
      answer: { ...COMPLETED.answer, unverified: ['R$ 878,00', '12 un'] },
    };
    const outcome = toOutcome(marked, HAIKU, { cards: 0, durationMs: 1 });
    const lines = outcomeLines(1, question, outcome);
    const answer = lines.indexOf('resposta: Peça 40 pães.');
    expect(lines[answer + 1]).toBe('não conferido: R$ 878,00; 12 un');
  });

  it('numa falha mostra o código e a ferramenta que faltou', () => {
    const failed = toOutcome(
      {
        status: 'FAILED',
        code: 'ASSISTANT_TIMEOUT',
        detail: 'status=400 type=invalid_request_error',
        trace: { usages: [], toolCalls: [], steps: [] },
      },
      HAIKU,
      { cards: 0, durationMs: 60_000 },
    );
    const lines = outcomeLines(2, question, failed);
    expect(lines).toContain('chamadas: nenhuma');
    expect(lines).toContain(
      'ferramentas: FALHOU (faltou find_supply, forecast_supply_order)',
    );
    expect(lines).toContain(
      'ERRO: ASSISTANT_TIMEOUT (status=400 type=invalid_request_error)',
    );
  });
});
