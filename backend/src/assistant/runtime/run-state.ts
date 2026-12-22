import type { SessionUser } from '../../auth/session-user.js';
import type {
  ChatMessage,
  ModelToolCall,
  ModelToolResult,
} from '../contracts/assistant-model.js';
import type { AnswerCard, CardDraft } from '../contracts/answer-parts.js';
import type {
  RunStepRecord,
  ToolCallRecord,
} from '../contracts/assistant-run.js';
import type {
  ConversationChannel,
  MessageSource,
} from '../contracts/conversation.js';
import type { EmitEvent } from '../contracts/stream-events.js';
import type { TokenUsage } from '../contracts/token-usage.js';
import { answerCardOf } from '../domain/answer-card.js';
import type { ToolOutcome } from '../toolkit/assistant-toolkit.js';

export type { ToolCallRecord };

export type RunRequest = {
  user: SessionUser;
  /** Execução aberta no banco: origem dos cartões (`source.runId`). */
  runId: number;
  /** Janela da conversa terminando na pergunta nova. */
  messages: readonly ChatMessage[];
  /** Evidências da janela: perguntas do dono e texto dos cartões gravados (nunca o texto do modelo). */
  questions: readonly string[];
  cardTexts: readonly string[];
  today: string;
  /** Por onde a pergunta veio: no WhatsApp a tabela não aparece junto. Ausente = aba. */
  channel?: ConversationChannel;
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
  /** Rastro: cada chamada ao modelo e cada ferramenta, na ordem. */
  readonly steps: RunStepRecord[] = [];
  readonly cards: AnswerCard[] = [];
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

  /** Passo do modelo no rastro: tokens como o registro da execução soma (escrita do cache entra na entrada). */
  recordModelStep(usage: TokenUsage, durationMs: number): void {
    this.steps.push({
      index: this.steps.length,
      kind: 'MODEL',
      tool: null,
      input: null,
      output: null,
      outcome: null,
      durationMs,
      inputTokens: usage.inputTokens + usage.cacheWriteTokens,
      outputTokens: usage.outputTokens,
      cachedTokens: usage.cacheReadTokens,
    });
  }

  private recordToolStep(
    call: ModelToolCall,
    outcome: ToolOutcome,
    durationMs: number,
  ): void {
    this.steps.push({
      index: this.steps.length,
      kind: 'TOOL',
      tool: call.name,
      input: call.input,
      output: outcome.ok ? outcome.output : { error: outcome.error },
      outcome: outcome.ok ? 'ok' : 'error',
      durationMs,
      inputTokens: 0,
      outputTokens: 0,
      cachedTokens: 0,
    });
  }

  /** Cartão da ferramenta que acabou de rodar, com versão e o passo de origem (o refino refaz esse passo). */
  addCard(draft: CardDraft): AnswerCard {
    const stepIndex = this.steps.length - 1;
    const card = answerCardOf(draft, { runId: this.request.runId, stepIndex });
    this.cards.push(card);
    return card;
  }

  /** Registra a chamada e devolve o resultado no formato que volta ao modelo. */
  record(
    call: ModelToolCall,
    outcome: ToolOutcome,
    durationMs: number,
  ): ModelToolResult {
    const result = outcome.ok ? 'ok' : 'error';
    this.recordToolStep(call, outcome, durationMs);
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
