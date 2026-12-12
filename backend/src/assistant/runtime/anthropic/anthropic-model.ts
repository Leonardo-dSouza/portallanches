import Anthropic from '@anthropic-ai/sdk';
import type {
  AssistantModel,
  ModelRequest,
  ModelStep,
  ModelToolResult,
  ModelTurn,
  StepOptions,
} from '../../contracts/assistant-model.js';
import {
  MAX_TOKENS,
  toAnthropicTool,
  toMessageParam,
  toStepStop,
  toSystem,
  toTokenUsage,
  toToolResults,
} from './anthropic-request.js';
import type { AssistantModelSettings } from './model-registry.js';
import { toModelError } from './provider-errors.js';

/** O pedaço do `MessageStream` do SDK que o adaptador usa (o fake das specs implementa só isto). */
export interface AnthropicStream {
  on(event: 'text', listener: (delta: string) => void): unknown;
  finalMessage(): Promise<Anthropic.Message>;
}

/** O pedaço do cliente do SDK que o adaptador usa. */
export interface AnthropicMessagesClient {
  messages: {
    stream(
      body: Anthropic.MessageStreamParams,
      options: { signal: AbortSignal },
    ): AnthropicStream;
  };
}

/** Uma resposta: guarda as mensagens no formato da API, com os blocos de pensamento devolvidos intactos. */
class AnthropicTurn implements ModelTurn {
  private readonly messages: Anthropic.MessageParam[];
  private readonly tools: Anthropic.Tool[];
  private readonly system: Anthropic.TextBlockParam[];

  constructor(
    private readonly client: AnthropicMessagesClient,
    private readonly model: string,
    request: ModelRequest,
  ) {
    this.messages = request.messages.map(toMessageParam);
    this.tools = request.tools.map(toAnthropicTool);
    this.system = toSystem(request);
  }

  async step(options: StepOptions): Promise<ModelStep> {
    try {
      const stream = this.client.messages.stream(this.params(options), {
        signal: options.signal,
      });
      stream.on('text', (delta) => options.onText(delta));
      return this.toStep(await stream.finalMessage());
    } catch (error) {
      throw toModelError(error);
    }
  }

  answer(results: readonly ModelToolResult[]): void {
    this.messages.push(toToolResults(results));
  }

  /** Pensamento adaptativo padrão (não mostrado), esforço baixo de conversa, cache no fim do histórico. */
  private params(options: StepOptions): Anthropic.MessageStreamParams {
    return {
      model: this.model,
      max_tokens: MAX_TOKENS,
      system: this.system,
      tools: this.tools,
      tool_choice: { type: options.allowTools ? 'auto' : 'none' },
      messages: [...this.messages],
      output_config: { effort: 'low' },
      cache_control: { type: 'ephemeral' },
    };
  }

  private toStep(message: Anthropic.Message): ModelStep {
    this.messages.push({ role: 'assistant', content: message.content });
    const toolCalls = message.content
      .filter((block) => block.type === 'tool_use')
      .map((block) => ({ id: block.id, name: block.name, input: block.input }));
    const text = message.content
      .map((block) => (block.type === 'text' ? block.text : ''))
      .join('');
    const stop = toStepStop(message.stop_reason);
    return { text, toolCalls, stop, usage: toTokenUsage(message.usage) };
  }
}

/**
 * Adaptador da porta `AssistantModel` sobre a Messages API (stream). Só este diretório importa o SDK.
 *
 * @example new AnthropicModel(client, 'claude-haiku-5-5').open(request).step(options)
 */
export class AnthropicModel implements AssistantModel {
  readonly provider = 'anthropic';

  constructor(
    private readonly client: AnthropicMessagesClient,
    readonly model: string,
  ) {}

  open(request: ModelRequest): ModelTurn {
    return new AnthropicTurn(this.client, this.model, request);
  }
}

/**
 * Modelo real a partir do ambiente, ou nulo sem chave (assistente desligado). A chave vai explícita: sem
 * ela o SDK usaria um perfil do `ant auth login` da máquina.
 *
 * @example createAnthropicModel(readModelSettings(process.env)) // AnthropicModel | null
 */
export function createAnthropicModel(
  settings: AssistantModelSettings,
): AssistantModel | null {
  if (!settings.enabled) return null;
  const client = new Anthropic({ apiKey: settings.apiKey, maxRetries: 2 });
  return new AnthropicModel(client, settings.model);
}
