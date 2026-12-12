// Porta do modelo (decisão de 11/12: SDK oficial da Anthropic atrás de uma interface nossa). O runner só vê
// esta forma; o adaptador em `runtime/anthropic/` guarda o formato do provedor (blocos de pensamento inclusos).
import type { AssistantErrorCode } from './assistant-run.js';
import type { ToolDefinition } from './assistant-tool.js';
import type { MessageRole } from './conversation.js';
import type { TokenUsage } from './token-usage.js';

/** Mensagem da conversa como o modelo vê: só o texto mostrado na aba. */
export type ChatMessage = { role: MessageRole; content: string };

export type ModelToolCall = { id: string; name: string; input: unknown };

/** Resultado de uma ferramenta já em JSON (ou a mensagem de erro, com `isError`). */
export type ModelToolResult = {
  callId: string;
  content: string;
  isError: boolean;
};

/** Por que o passo parou: terminou, quer ferramentas, cortou no limite de tokens ou recusou. */
export type StepStop = 'end' | 'tool_use' | 'max_tokens' | 'refusal';

export type ModelStep = {
  text: string;
  toolCalls: ModelToolCall[];
  stop: StepStop;
  usage: TokenUsage;
};

export type StepOptions = {
  /** Falso no último passo: o modelo tem de responder com o que já tem. */
  allowTools: boolean;
  signal: AbortSignal;
  onText(delta: string): void;
};

/** Uma resposta em andamento: passos do modelo intercalados com os resultados das ferramentas. */
export interface ModelTurn {
  step(options: StepOptions): Promise<ModelStep>;
  /** Responde às chamadas do último passo; o próximo passo já as vê. */
  answer(results: readonly ModelToolResult[]): void;
}

export type ModelRequest = {
  /** Instruções fixas (vão para o cache do provedor). */
  instructions: string;
  /** O que muda a cada pergunta (data de hoje); entra depois do trecho em cache. */
  context: string;
  /** Janela da conversa terminando na pergunta nova. */
  messages: readonly ChatMessage[];
  tools: readonly ToolDefinition[];
};

export interface AssistantModel {
  readonly provider: string;
  readonly model: string;
  open(request: ModelRequest): ModelTurn;
}

/**
 * Falha do provedor já traduzida para um código estável. `detail` é só para o log (status e tipo do erro);
 * a mensagem do provedor nunca entra aqui.
 *
 * @example throw new ModelError('PROVIDER_LIMIT', 'status=429 type=rate_limit_error')
 */
export class ModelError extends Error {
  override readonly name = 'ModelError';

  constructor(
    readonly code: AssistantErrorCode,
    readonly detail: string,
  ) {
    super(`${code} (${detail})`);
  }
}
