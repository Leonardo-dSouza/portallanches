import Anthropic from '@anthropic-ai/sdk';
import {
  ModelError,
  type ModelRequest,
} from '../../contracts/assistant-model.js';
import { AnthropicModel, createAnthropicModel } from './anthropic-model.js';
import {
  FakeAnthropicClient,
  type ScriptedMessage,
} from './fake-anthropic-client.fixture.js';

const REQUEST: ModelRequest = {
  instructions: 'instruções fixas',
  context: 'Hoje é sexta-feira',
  messages: [
    { role: 'USER', content: 'oi' },
    { role: 'ASSISTANT', content: 'olá' },
    { role: 'USER', content: 'quanto de fiado?' },
  ],
  tools: [
    {
      name: 'get_fiado_totals',
      description: 'Fiado em aberto',
      inputSchema: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
    },
  ],
};

const THINKING = {
  type: 'thinking',
  thinking: '',
  signature: 'sig',
} as Anthropic.ContentBlock;
const TOOL_USE = {
  type: 'tool_use',
  id: 'toolu_1',
  name: 'get_fiado_totals',
  input: {},
} as Anthropic.ContentBlock;
const text = (value: string) =>
  ({ type: 'text', text: value, citations: null }) as Anthropic.ContentBlock;

function turnWith(script: ScriptedMessage[]) {
  const client = new FakeAnthropicClient(script);
  const turn = new AnthropicModel(client, 'claude-haiku-5-5').open(REQUEST);
  const deltas: string[] = [];
  const options = (allowTools: boolean) => ({
    allowTools,
    signal: new AbortController().signal,
    onText: (delta: string) => deltas.push(delta),
  });
  return { client, turn, deltas, options };
}

const apiError = (status: number, type: string) =>
  Anthropic.APIError.generate(
    status,
    { type: 'error', error: { type, message: 'mensagem secreta do provedor' } },
    'mensagem secreta do provedor',
    new Headers(),
  );

async function failureOf(error: unknown): Promise<unknown> {
  const { turn, options } = turnWith([{ fails: error }]);
  return turn.step(options(true)).catch((caught: unknown) => caught);
}

describe('AnthropicModel', () => {
  it('pedido: modelo, cache nas instruções e no histórico, ferramentas sem strict, esforço baixo', async () => {
    const { client, turn, options } = turnWith([
      { content: [text('ok')], stopReason: 'end_turn' },
    ]);

    await turn.step(options(true));

    const [request] = client.requests;
    expect(request).toMatchObject({
      model: 'claude-haiku-5-5',
      max_tokens: 4096,
      tool_choice: { type: 'auto' },
      output_config: { effort: 'low' },
      cache_control: { type: 'ephemeral' },
    });
    expect(request.system).toEqual([
      {
        type: 'text',
        text: 'instruções fixas',
        cache_control: { type: 'ephemeral' },
      },
      { type: 'text', text: 'Hoje é sexta-feira' },
    ]);
    expect(request.tools).toEqual([
      expect.objectContaining({
        name: 'get_fiado_totals',
        input_schema: expect.objectContaining({ type: 'object' }),
      }),
    ]);
    // Regressão 2026-12-21: com strict nas 13 ferramentas a API recusou o pedido (400, "The compiled
    // grammar is too large"); a entrada é conferida pelo zod do bindTool.
    expect(request.tools?.[0]).not.toHaveProperty('strict');
    expect(request.messages.map((message) => message.role)).toEqual([
      'user',
      'assistant',
      'user',
    ]);
    expect(request).not.toHaveProperty('thinking');
  });

  it('passo com ferramenta: texto ao vivo, chamada, uso; o próximo pedido leva o pensamento e o resultado', async () => {
    const { client, turn, deltas, options } = turnWith([
      {
        deltas: ['Vou ', 'ver.'],
        content: [THINKING, text('Vou ver.'), TOOL_USE],
        stopReason: 'tool_use',
        usage: { input: 900, output: 40, cacheRead: 3000, cacheWrite: 120 },
      },
      { content: [text('São R$ 200,00.')], stopReason: 'end_turn' },
    ]);

    const first = await turn.step(options(true));
    turn.answer([
      { callId: 'toolu_1', content: '{"openTotal":"200.00"}', isError: false },
    ]);
    await turn.step(options(false));

    expect(deltas).toEqual(['Vou ', 'ver.']);
    expect(first).toEqual({
      text: 'Vou ver.',
      toolCalls: [{ id: 'toolu_1', name: 'get_fiado_totals', input: {} }],
      stop: 'tool_use',
      usage: {
        inputTokens: 900,
        outputTokens: 40,
        cacheReadTokens: 3000,
        cacheWriteTokens: 120,
      },
    });
    const second = client.requests[1];
    expect(second.tool_choice).toEqual({ type: 'none' });
    expect(second.messages.at(-2)).toEqual({
      role: 'assistant',
      content: [THINKING, text('Vou ver.'), TOOL_USE],
    });
    expect(second.messages.at(-1)).toEqual({
      role: 'user',
      content: [
        {
          type: 'tool_result',
          tool_use_id: 'toolu_1',
          content: '{"openTotal":"200.00"}',
          is_error: false,
        },
      ],
    });
  });

  it.each([
    ['refusal', 'refusal'],
    ['max_tokens', 'max_tokens'],
    ['model_context_window_exceeded', 'max_tokens'],
    ['end_turn', 'end'],
  ] as const)('stop_reason %s vira %s', async (stopReason, expected) => {
    const { turn, options } = turnWith([{ content: [text('x')], stopReason }]);

    expect((await turn.step(options(true))).stop).toBe(expected);
  });

  it('stop_reason schema_enforcement_failed: descarta a resposta e as chamadas, vira falha do provedor', async () => {
    const { turn, options } = turnWith([
      {
        content: [text('pela metade'), TOOL_USE],
        stopReason: 'schema_enforcement_failed',
      },
    ]);

    const failure = await turn.step(options(true)).catch((e: unknown) => e);

    expect(failure).toBeInstanceOf(ModelError);
    expect(failure).toMatchObject({
      code: 'PROVIDER_UNAVAILABLE',
      detail: 'stop_reason=schema_enforcement_failed',
    });
  });

  it.each([
    [429, 'rate_limit_error', 'PROVIDER_LIMIT'],
    [402, 'billing_error', 'PROVIDER_NO_CREDIT'],
    [529, 'overloaded_error', 'PROVIDER_UNAVAILABLE'],
    [500, 'api_error', 'PROVIDER_UNAVAILABLE'],
    [401, 'authentication_error', 'PROVIDER_UNAVAILABLE'],
  ])(
    'erro %i %s vira %s, sem a mensagem do provedor',
    async (status, type, code) => {
      const failure = await failureOf(apiError(status, type));

      expect(failure).toBeInstanceOf(ModelError);
      expect(failure).toMatchObject({
        code,
        detail: `status=${status} type=${type}`,
      });
      expect(String((failure as Error).message)).not.toContain('secreta');
    },
  );

  it('falha de conexão vira PROVIDER_UNAVAILABLE; cancelamento passa como está', async () => {
    const connection = await failureOf(
      new Anthropic.APIConnectionError({ message: 'ECONNRESET' }),
    );
    const aborted = new Anthropic.APIUserAbortError();

    expect(connection).toMatchObject({ code: 'PROVIDER_UNAVAILABLE' });
    expect(await failureOf(aborted)).toBe(aborted);
  });

  it('o sinal da resposta vai para o SDK', async () => {
    const { client, turn } = turnWith([
      { content: [text('ok')], stopReason: 'end_turn' },
    ]);
    const signal = new AbortController().signal;

    await turn.step({ allowTools: true, signal, onText: () => undefined });

    expect(client.signals[0]).toBe(signal);
  });
});

describe('createAnthropicModel', () => {
  it('sem chave: nulo (desligado); com chave: o modelo configurado', () => {
    expect(
      createAnthropicModel({ enabled: false, model: 'claude-haiku-5-5' }),
    ).toBeNull();
    const model = createAnthropicModel({
      enabled: true,
      model: 'claude-haiku-5-5',
      apiKey: 'sk-test',
    });
    expect(model).toMatchObject({
      provider: 'anthropic',
      model: 'claude-haiku-5-5',
    });
  });
});
