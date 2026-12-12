import type { SessionUser } from '../../auth/session-user.js';
import type {
  ChatMessage,
  ModelToolCall,
  ModelToolResult,
} from '../contracts/assistant-model.js';
import type { ToolCallRecord } from '../contracts/assistant-run.js';
import type { MessageSource } from '../contracts/conversation.js';
import type { EmitEvent } from '../contracts/stream-events.js';
import type { TokenUsage } from '../contracts/token-usage.js';
import type { ToolOutcome } from '../toolkit/assistant-toolkit.js';

export type { ToolCallRecord };

export type RunRequest = {
  user: SessionUser;
  /** Janela da conversa terminando na pergunta nova. */
  messages: readonly ChatMessage[];
  today: string;
  /** Aborta quando a aba fecha a conexão. */
  signal: AbortSignal;
  emit: EmitEvent;
};

/**
 * Acumula uma resposta em andamento: texto ao vivo, tokens por passo, chamadas e fontes.
 *
 * @example const state = new RunState(request); state.write('Olá');
 */
export class RunState {
  readonly usages: TokenUsage[] = [];
  readonly toolCalls: ToolCallRecord[] = [];
  readonly toolOutputs: unknown[] = [];
  private readonly sourcesByTool = new Map<string, MessageSource>();
  private written = '';
  private stepStarted = false;
  refused = false;

  constructor(readonly request: RunRequest) {}

  get text(): string {
    return this.written;
  }

  get sources(): MessageSource[] {
    return [...this.sourcesByTool.values()];
  }

  /** Marca o começo de um passo: o primeiro texto dele fica separado do anterior por uma linha em branco. */
  startStep(): void {
    this.stepStarted = true;
  }

  write(delta: string): void {
    if (!delta) return;
    const separator = this.stepStarted && this.written.trim() ? '\n\n' : '';
    this.stepStarted = false;
    this.written += separator + delta;
    this.request.emit({ type: 'delta', text: separator + delta });
  }

  /** Registra a chamada e devolve o resultado no formato que volta ao modelo. */
  record(call: ModelToolCall, outcome: ToolOutcome): ModelToolResult {
    const result = outcome.ok ? 'ok' : 'error';
    this.toolCalls.push({
      name: call.name,
      input: call.input,
      outcome: result,
    });
    if (!outcome.ok) {
      return { callId: call.id, content: outcome.error, isError: true };
    }
    this.toolOutputs.push(outcome.output);
    this.sourcesByTool.set(outcome.name, {
      tool: outcome.name,
      label: outcome.label,
    });
    const content = JSON.stringify(outcome.output);
    return { callId: call.id, content, isError: false };
  }
}
