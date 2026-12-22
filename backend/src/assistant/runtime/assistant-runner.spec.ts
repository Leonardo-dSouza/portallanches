import { ModelError } from '../contracts/assistant-model.js';
import type { AssistantStreamEvent } from '../contracts/stream-events.js';
import {
  INCOMPLETE_NOTICE,
  REFUSAL_NOTICE,
} from '../constants/assistant-instructions.js';
import { OWNER, PAO, TODAY } from '../tools/tool-fakes.fixture.js';
import { fakeToolkit } from '../toolkit/toolkit-fakes.fixture.js';
import { AssistantRunner, type RunResult } from './assistant-runner.js';
import {
  FakeAssistantModel,
  type ScriptedStep,
} from './fake-assistant-model.fixture.js';

const QUESTION = [{ role: 'USER' as const, content: 'quanto tenho de fiado?' }];
const RUN_ID = 77;

async function runScript(
  script: ScriptedStep[],
  options: {
    timeoutMs?: number;
    abort?: AbortController;
    question?: string;
    cardTexts?: string[];
  } = {},
) {
  const model = new FakeAssistantModel(script);
  const limits = { maxSteps: 6, timeoutMs: options.timeoutMs ?? 5_000 };
  const runner = new AssistantRunner(model, fakeToolkit(), limits);
  const events: AssistantStreamEvent[] = [];
  const signal = (options.abort ?? new AbortController()).signal;
  const messages = options.question
    ? [{ role: 'USER' as const, content: options.question }]
    : QUESTION;
  const result = await runner.run({
    user: OWNER,
    runId: RUN_ID,
    questions: messages.map((message) => message.content),
    cardTexts: options.cardTexts ?? [],
    messages,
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
      cards: [],
      unverified: [],
    });
    expect(model.answers[0]).toEqual([
      {
        callId: 'call_1_0',
        content: '{"customers":2,"openTotal":"200.00"}',
        isError: false,
      },
    ]);
    expect(model.requests[0].context).toContain('(2026-12-16)');
    expect(model.requests[0].tools).toHaveLength(14);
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
      card: {
        kind: 'forecast',
        v: 1,
        options: [],
        source: { runId: RUN_ID, stepIndex: 1 },
        rows: [{ toOrder: expect.any(Number) }],
      },
    });
  });

  it('o cartão vai na resposta, com versão e passo de origem', async () => {
    const { result } = await runScript([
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

    expect(answerOf(result)?.cards).toMatchObject([
      { kind: 'forecast', v: 1, source: { runId: RUN_ID, stepIndex: 1 } },
    ]);
  });

  it('cada chamada ao modelo e cada ferramenta vira um passo do rastro', async () => {
    const { result } = await runScript([
      { calls: [{ name: 'get_fiado_totals', input: {} }] },
      { deltas: ['São 2 clientes, R$ 200,00.'] },
    ]);

    expect(result.trace.steps).toMatchObject([
      {
        index: 0,
        kind: 'MODEL',
        tool: null,
        inputTokens: 1000,
        outputTokens: 100,
      },
      {
        index: 1,
        kind: 'TOOL',
        tool: 'get_fiado_totals',
        input: {},
        output: { customers: 2, openTotal: '200.00' },
        outcome: 'ok',
        inputTokens: 0,
      },
      { index: 2, kind: 'MODEL', tool: null, outputTokens: 100 },
    ]);
    expect(result.trace.steps[1].durationMs).toEqual(expect.any(Number));
  });

  it('ferramenta com erro: passo com a mensagem do erro', async () => {
    const { result } = await runScript([
      { calls: [{ name: 'get_fiado_totals', input: { userId: 99 } }] },
      { deltas: ['Não consegui.'] },
    ]);

    expect(result.trace.steps[1]).toMatchObject({
      kind: 'TOOL',
      outcome: 'error',
      output: { error: expect.stringContaining('Entrada inválida') },
    });
  });

  it('R$ que nenhuma ferramenta sustenta: fica, marcado como não conferido', async () => {
    const { events, result } = await runScript([
      { calls: [{ name: 'get_fiado_totals', input: {} }] },
      { deltas: ['Você tem R$ 950,00 de fiado.'] },
    ]);

    expect(events.map((event) => event.type)).not.toContain('replace');
    expect(result.status).toBe('COMPLETED');
    expect(answerOf(result)).toMatchObject({
      text: 'Você tem R$ 950,00 de fiado.',
      originalText: null,
      unverified: ['R$ 950,00'],
    });
  });

  it('valor do texto de um cartão da janela vale como fonte', async () => {
    const { result } = await runScript([{ deltas: ['Foram R$ 282,00.'] }], {
      cardTexts: ['Total — 20 un — R$ 282,00'],
    });

    expect(answerOf(result)?.unverified).toEqual([]);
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

  // Regressão 2026-12-22: o dono viu "[Cartão na tela]" no fim da resposta do WhatsApp.
  it('marca do cartão copiada pelo modelo não chega ao dono; o original fica guardado', async () => {
    const copied = 'Tudo certo.\n\n[Cartão na tela]\nResumo das vendas';
    const { events, result } = await runScript([{ deltas: [copied] }]);

    expect(result.status).toBe('COMPLETED');
    expect(answerOf(result)).toMatchObject({
      text: 'Tudo certo.',
      originalText: copied,
    });
    expect(events.at(-1)).toEqual({ type: 'replace', text: 'Tudo certo.' });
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
