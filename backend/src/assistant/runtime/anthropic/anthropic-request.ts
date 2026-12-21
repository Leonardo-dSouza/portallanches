// Conversões entre a porta `AssistantModel` e o formato da Messages API (SDK 1.20.0, skill claude-api).
import type Anthropic from '@anthropic-ai/sdk';
import type {
  ChatMessage,
  ModelRequest,
  ModelToolResult,
  StepStop,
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

const STOPS: Record<Anthropic.StopReason, StepStop> = {
  end_turn: 'end',
  stop_sequence: 'end',
  pause_turn: 'end',
  model_context_window_exceeded: 'max_tokens',
  max_tokens: 'max_tokens',
  tool_use: 'tool_use',
  refusal: 'refusal',
};

export function toStepStop(reason: Anthropic.StopReason | null): StepStop {
  return reason === null ? 'end' : STOPS[reason];
}

export function toTokenUsage(usage: Anthropic.Usage): TokenUsage {
  return {
    inputTokens: usage.input_tokens,
    outputTokens: usage.output_tokens,
    cacheReadTokens: usage.cache_read_input_tokens ?? 0,
    cacheWriteTokens: usage.cache_creation_input_tokens ?? 0,
  };
}
