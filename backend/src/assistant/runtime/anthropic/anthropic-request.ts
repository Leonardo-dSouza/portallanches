// Conversões entre a porta `AssistantModel` e o formato da Messages API (SDK 1.25.0, skill claude-api).
import type Anthropic from '@anthropic-ai/sdk';
import {
  ModelError,
  type ChatMessage,
  type ModelRequest,
  type ModelToolResult,
  type StepStop,
} from '../../contracts/assistant-model.js';
import type { ToolDefinition } from '../../contracts/assistant-tool.js';
import type { TokenUsage } from '../../contracts/token-usage.js';

/** Respostas curtas; o pensamento adaptativo do Haiku 5.5 também conta aqui. */
export const MAX_TOKENS = 4096;

/**
 * Sem `strict`: com as 13 ferramentas da Etapa 1.5 a gramática compilada passou do limite interno da API
 * (400 "The compiled grammar is too large", 2026-12-21), mesmo dentro dos limites explícitos. A entrada é
 * conferida pelo zod do `bindTool`, e o erro volta ao modelo com o formato esperado.
 * Sem `eager_input_streaming`: as entradas são pequenas.
 */
export function toAnthropicTool(definition: ToolDefinition): Anthropic.Tool {
  return {
    name: definition.name,
    description: definition.description,
    input_schema: { ...definition.inputSchema, type: 'object' },
  };
}

/** Instruções com o marcador de cache (prefixo estável: ferramentas + instruções); a data vem depois dele. */
export function toSystem(request: ModelRequest): Anthropic.TextBlockParam[] {
  return [
    {
      type: 'text',
      text: request.instructions,
      cache_control: { type: 'ephemeral' },
    },
    { type: 'text', text: request.context },
  ];
}

export function toMessageParam(message: ChatMessage): Anthropic.MessageParam {
  const role = message.role === 'USER' ? 'user' : 'assistant';
  return { role, content: message.content };
}

/** Todos os resultados de um passo numa só mensagem do usuário, como a API pede. */
export function toToolResults(
  results: readonly ModelToolResult[],
): Anthropic.MessageParam {
  return {
    role: 'user',
    content: results.map((result) => ({
      type: 'tool_result',
      tool_use_id: result.callId,
      content: result.content,
      is_error: result.isError,
    })),
  };
}

/** Parada em que a API manda descartar a resposta inteira, sem rodar as ferramentas dela. */
type DiscardedStop = 'schema_enforcement_failed';

const STOPS: Record<Exclude<Anthropic.StopReason, DiscardedStop>, StepStop> = {
  end_turn: 'end',
  stop_sequence: 'end',
  pause_turn: 'end',
  model_context_window_exceeded: 'max_tokens',
  max_tokens: 'max_tokens',
  tool_use: 'tool_use',
  refusal: 'refusal',
};

/**
 * `schema_enforcement_failed` (SDK 1.24.0): a saída não bateu com o esquema. Só vem com `strict` ou formato de
 * saída, que não usamos, em modelos depois do Claude 5.5; se vier, é falha do provedor, nunca resposta.
 *
 * @example toStepStop('end_turn') // 'end'
 */
export function toStepStop(reason: Anthropic.StopReason | null): StepStop {
  if (reason === null) return 'end';
  if (reason === 'schema_enforcement_failed') {
    throw new ModelError('PROVIDER_UNAVAILABLE', `stop_reason=${reason}`);
  }
  return STOPS[reason];
}

export function toTokenUsage(usage: Anthropic.Usage): TokenUsage {
  return {
    inputTokens: usage.input_tokens,
    outputTokens: usage.output_tokens,
    cacheReadTokens: usage.cache_read_input_tokens ?? 0,
    cacheWriteTokens: usage.cache_creation_input_tokens ?? 0,
  };
}
