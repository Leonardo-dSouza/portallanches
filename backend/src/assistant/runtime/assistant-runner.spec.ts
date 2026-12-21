import { ModelError } from '../contracts/assistant-model.js';
import type { AssistantStreamEvent } from '../contracts/stream-events.js';
import {
  INCOMPLETE_NOTICE,
  REFUSAL_NOTICE,
  UNGROUNDED_NOTICE,
} from '../constants/assistant-instructions.js';
import { OWNER, PAO, TODAY } from '../tools/tool-fakes.fixture.js';
import { fakeToolkit } from '../toolkit/toolkit-fakes.fixture.js';
import { AssistantRunner, type RunResult } from './assistant-runner.js';
import {
  FakeAssistantModel,
  type ScriptedStep,
} from './fake-assistant-model.fixture.js';

const QUESTION = [{ role: 'USER' as const, content: 'quanto tenho de fiado?' }];

async function runScript(
  script: ScriptedStep[],
  options: {
    timeoutMs?: number;
    abort?: AbortController;
    question?: string;
  } = {},
) {
  const model = new FakeAssistantModel(script);
  const limits = { maxSteps: 6, timeoutMs: options.timeoutMs ?? 5_000 };
  const runner = new AssistantRunner(model, fakeToolkit(), limits);
  const events: AssistantStreamEvent[] = [];
  const signal = (options.abort ?? new AbortController()).signal;
  const result = await runner.run({
    user: OWNER,
    messages: options.question
      ? [{ role: 'USER' as const, content: options.question }]
      : QUESTION,
    today: TODAY,
    signal,
    emit: (event) => events.push(event),
  });
  return { model, events, result };
}

const answerOf = (result: RunResult) =>
  result.status === 'FAILED' ? null : result.answer;

describe('AssistantRunner', () => {
  it('chamada de ferramenta → resultado → texto, com eventos na ordem e fonte', async () => {
    const { model, events, result } = await runScript([
      {
        deltas: ['Vou ver.'],
        calls: [{ name: 'get_fiado_totals', input: {} }],
      },
      { deltas: ['São 2 clientes, ', 'R$ 200,00 no total.'] },
    ]);

    expect(events.map((event) => event.type)).toEqual([
      'delta',
      'step',
      'delta',
      'delta',
    ]);
    expect(events[1]).toEqual({
      type: 'step',
      tool: 'get_fiado_totals',
      label: 'Fiado em aberto',
    });
    expect(result.status).toBe('COMPLETED');
    expect(answerOf(result)).toEqual({
      text: 'Vou ver.\n\nSão 2 clientes, R$ 200,00 no total.',
      originalText: null,
      sources: [{ tool: 'get_fiado_totals', label: 'Fiado em aberto' }],
    });
    expect(model.answers[0]).toEqual([
      {
        callId: 'call_1_0',
        content: '{"customers":2,"openTotal":"200.00"}',
        isError: false,
      },
    ]);
    expect(model.requests[0].context).toContain('(2026-12-16)');
    expect(model.requests[0].tools).toHaveLength(12);
  });

  it('calcular aceita valor da pergunta do dono e da saída desta execução', async () => {
    const parcelas = [
      { rotulo: 'fiado', valor: '200.00', sinal: '+' },
      { rotulo: 'reserva', valor: '50.00', sinal: '+' },
    ];
    const { model } = await runScript(
      [
        { calls: [{ name: 'get_fiado_totals', input: {} }] },
        {
          calls: [
            {
              name: 'calcular',
              input: { operacao: 'soma', unidade: 'reais', parcelas },
            },
          ],
        },
        { deltas: ['Dá R$ 250,00.'] },
      ],
      { question: 'fiado mais os R$ 50 da reserva?' },
    );

    expect(model.answers[1][0]).toMatchObject({ isError: false });
    expect(model.answers[1][0].content).toContain('"result":"250.00"');
  });

  it('previsão de pedido emite o cartão com a conta logo depois do step', async () => {
    const { events } = await runScript([
      {
        calls: [
          {
            name: 'forecast_supply_order',
            input: { insumoId: PAO, dias: ['sexta'] },
          },
        ],
      },
      { deltas: ['Peça 16.'] },
    ]);

    expect(events.map((event) => event.type)).toEqual([
      'step',
      'card',
      'delta',
    ]);
    expect(events[1]).toMatchObject({
      type: 'card',
      kind: 'forecast',
      data: { toOrder: expect.any(Number) },
    });
  });

  it('R$ que nenhuma ferramenta sustenta: replace com o aviso, original guardado', async () => {
    const { events, result } = await runScript([
      { calls: [{ name: 'get_fiado_totals', input: {} }] },
      { deltas: ['Você tem R$ 950,00 de fiado.'] },
    ]);

    expect(events.at(-1)).toEqual({ type: 'replace', text: UNGROUNDED_NOTICE });
    expect(result.status).toBe('REPLACED');
    expect(answerOf(result)?.originalText).toBe('Você tem R$ 950,00 de fiado.');
  });

  it('6º passo vai sem ferramentas; chamadas nele não rodam; sem texto vira aviso', async () => {
    const call = { calls: [{ name: 'get_fiado_totals', input: {} }] };
    const { model, result } = await runScript(
      Array.from({ length: 6 }, () => call),
    );

    expect(model.allowTools).toEqual([true, true, true, true, true, false]);
    expect(model.answers).toHaveLength(5);
    expect(answerOf(result)?.text).toBe(INCOMPLETE_NOTICE);
    expect(result.trace.usages).toHaveLength(6);
  });

  it('entrada cortada no limite de tokens não roda a ferramenta', async () => {
    const { model, result } = await runScript([
      {
        deltas: ['Consultando'],
        calls: [{ name: 'get_fiado_totals', input: {} }],
        stop: 'max_tokens',
      },
    ]);

    expect(model.answers).toHaveLength(0);
    expect(result.trace.toolCalls).toEqual([]);
  });

  it('recusa do provedor: aviso fixo', async () => {
    const { result } = await runScript([{ deltas: ['Não'], stop: 'refusal' }]);

    expect(answerOf(result)).toMatchObject({
      text: REFUSAL_NOTICE,
      originalText: 'Não',
    });
  });

  it('userId na entrada é recusado e o erro volta ao modelo; o registro não guarda resultado', async () => {
    const { model, result } = await runScript([
      { calls: [{ name: 'get_fiado_totals', input: { userId: 99 } }] },
      { deltas: ['Não consegui consultar.'] },
    ]);

    expect(model.answers[0][0].isError).toBe(true);
    expect(result.trace.toolCalls).toEqual([
      { name: 'get_fiado_totals', input: { userId: 99 }, outcome: 'error' },
    ]);
  });

  it('passou do prazo: ASSISTANT_TIMEOUT', async () => {
    const { result } = await runScript([{ hangs: true }], { timeoutMs: 20 });

    expect(result).toMatchObject({
      status: 'FAILED',
      code: 'ASSISTANT_TIMEOUT',
    });
  });

  it('aba fechada: falha sem código (ninguém para avisar)', async () => {
    const abort = new AbortController();
    setTimeout(() => abort.abort(), 10);

    const { result } = await runScript([{ hangs: true }], { abort });

    expect(result).toMatchObject({ status: 'FAILED', code: null });
  });

  it('erro do provedor: código estável e detalhe só com status e tipo', async () => {
    const limit = new ModelError(
      'PROVIDER_LIMIT',
      'status=429 type=rate_limit_error',
    );

    const { result } = await runScript([{ fails: limit }]);

    expect(result).toMatchObject({
      status: 'FAILED',
      code: 'PROVIDER_LIMIT',
      detail: 'status=429 type=rate_limit_error',
    });
  });

  it('erro inesperado: PROVIDER_UNAVAILABLE com só o nome do erro', async () => {
    const { result } = await runScript([
      { fails: new TypeError('segredo no texto') },
    ]);

    expect(result).toMatchObject({
      status: 'FAILED',
      code: 'PROVIDER_UNAVAILABLE',
      detail: 'TypeError',
    });
  });
});
