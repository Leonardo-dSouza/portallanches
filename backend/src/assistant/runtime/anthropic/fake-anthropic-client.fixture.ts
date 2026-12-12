// Cliente de mentira com o pedaço do SDK que o adaptador usa: guarda os pedidos e devolve mensagens com roteiro.
import type Anthropic from '@anthropic-ai/sdk';
import type {
  AnthropicMessagesClient,
  AnthropicStream,
} from './anthropic-model.js';

export type ScriptedMessage =
  | {
      deltas?: string[];
      content: Anthropic.ContentBlock[];
      stopReason: Anthropic.StopReason;
      usage?: {
        input: number;
        output: number;
        cacheRead?: number;
        cacheWrite?: number;
      };
    }
  | { fails: unknown };

const usageOf = (usage: {
  input: number;
  output: number;
  cacheRead?: number;
  cacheWrite?: number;
}) => ({
  input_tokens: usage.input,
  output_tokens: usage.output,
  cache_read_input_tokens: usage.cacheRead ?? null,
  cache_creation_input_tokens: usage.cacheWrite ?? null,
});

/** Só os campos que o adaptador lê; o resto da `Message` do SDK não importa aqui. */
function messageOf(
  script: Extract<ScriptedMessage, { content: unknown }>,
): Anthropic.Message {
  const message = {
    id: 'msg_fake',
    type: 'message',
    role: 'assistant',
    model: 'claude-haiku-5-5',
    content: script.content,
    stop_reason: script.stopReason,
    stop_sequence: null,
    usage: usageOf(script.usage ?? { input: 10, output: 5 }),
  };
  return message as unknown as Anthropic.Message;
}

class FakeStream implements AnthropicStream {
  private readonly listeners: ((delta: string) => void)[] = [];

  constructor(private readonly script: ScriptedMessage) {}

  on(_event: 'text', listener: (delta: string) => void): this {
    this.listeners.push(listener);
    return this;
  }

  async finalMessage(): Promise<Anthropic.Message> {
    if ('fails' in this.script) throw this.script.fails;
    const deltas = this.script.deltas ?? [];
    deltas.forEach((delta) =>
      this.listeners.forEach((listen) => listen(delta)),
    );
    return messageOf(this.script);
  }
}

/** `client.messages.stream` com roteiro; `requests` guarda cópias dos pedidos (as mensagens mudam depois). */
export class FakeAnthropicClient implements AnthropicMessagesClient {
  readonly requests: Anthropic.MessageStreamParams[] = [];
  readonly signals: AbortSignal[] = [];

  constructor(private readonly script: ScriptedMessage[]) {}

  readonly messages = {
    stream: (
      body: Anthropic.MessageStreamParams,
      options: { signal: AbortSignal },
    ): AnthropicStream => {
      this.requests.push(structuredClone(body));
      this.signals.push(options.signal);
      const next = this.script.shift() ?? {
        fails: new Error('roteiro acabou'),
      };
      return new FakeStream(next);
    },
  };
}
