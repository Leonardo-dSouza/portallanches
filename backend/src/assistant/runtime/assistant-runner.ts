import {
  ASSISTANT_INSTRUCTIONS,
  INCOMPLETE_NOTICE,
  REFUSAL_NOTICE,
  UNGROUNDED_NOTICE,
} from '../constants/assistant-instructions.js';
import {
  ModelError,
  type AssistantModel,
  type ModelToolCall,
  type ModelTurn,
} from '../contracts/assistant-model.js';
import type { AssistantErrorCode } from '../contracts/assistant-run.js';
import type { ToolRunContext } from '../contracts/assistant-tool.js';
import type { MessageSource } from '../contracts/conversation.js';
import type { TokenUsage } from '../contracts/token-usage.js';
import { assistantContext } from '../domain/assistant-context.js';
import { ungroundedAmounts } from '../domain/ungrounded-amounts.js';
import type { AssistantToolkit } from '../toolkit/assistant-toolkit.js';
import { RunState, type RunRequest, type ToolCallRecord } from './run-state.js';

export type RunLimits = { maxSteps: number; timeoutMs: number };

/** 6 passos (o último sem ferramentas) e 60 s por resposta (plano, "Minhas escolhas"). */
export const RUN_LIMITS: RunLimits = { maxSteps: 6, timeoutMs: 60_000 };

export type RunTrace = { usages: TokenUsage[]; toolCalls: ToolCallRecord[] };

export type RunAnswer = {
  /** O texto que fica na conversa (o aviso, quando trocado). */
  text: string;
  /** O texto do modelo quando foi trocado pelo aviso; nulo quando ficou. */
  originalText: string | null;
  sources: MessageSource[];
};

export type RunResult =
  | { status: 'COMPLETED' | 'REPLACED'; answer: RunAnswer; trace: RunTrace }
  | {
      status: 'FAILED';
      /** Nulo quando a aba fechou: ninguém para avisar. */
      code: AssistantErrorCode | null;
      detail: string;
      trace: RunTrace;
    };

/**
 * Laço manual de passos (não o Tool Runner do SDK): emite `step` a cada ferramenta, corta no 6º passo,
 * cancela quando a aba fecha ou passa de 60 s, e confere cada R$ do texto antes de deixar a resposta ficar.
 *
 * @example await runner.run({ user, messages, today, signal, emit }) // { status: 'COMPLETED', answer, trace }
 */
export class AssistantRunner {
  constructor(
    readonly model: AssistantModel,
    private readonly toolkit: AssistantToolkit,
    private readonly limits: RunLimits = RUN_LIMITS,
  ) {}

  async run(request: RunRequest): Promise<RunResult> {
    const deadline = AbortSignal.timeout(this.limits.timeoutMs);
    const signal = AbortSignal.any([request.signal, deadline]);
    const state = new RunState({ ...request, signal });
    try {
      await this.steps(state);
      return finish(state);
    } catch (error) {
      const code = deadline.aborted ? 'ASSISTANT_TIMEOUT' : failureCode(error);
      const left = request.signal.aborted && !deadline.aborted;
      return failure(state, left ? null : code, describe(error));
    }
  }

  private async steps(state: RunState): Promise<void> {
    const turn = this.open(state);
    for (let index = 0; index < this.limits.maxSteps; index += 1) {
      const allowTools = index < this.limits.maxSteps - 1;
      const calls = await this.step(turn, state, allowTools);
      if (calls.length === 0) return;
      turn.answer(await this.runTools(state, calls));
    }
  }

  private open(state: RunState): ModelTurn {
    return this.model.open({
      instructions: ASSISTANT_INSTRUCTIONS,
      context: assistantContext(state.request.today),
      messages: state.request.messages,
      tools: this.toolkit.definitions(),
    });
  }

  /** Um passo do modelo; devolve as chamadas a executar (nenhuma = acabou). */
  private async step(
    turn: ModelTurn,
    state: RunState,
    allowTools: boolean,
  ): Promise<ModelToolCall[]> {
    const { signal } = state.request;
    // Ferramentas não recebem o sinal: o prazo que venceu durante elas para aqui.
    signal.throwIfAborted();
    state.startStep();
    const onText = (delta: string) => state.write(delta);
    const step = await turn.step({ allowTools, signal, onText });
    state.usages.push(step.usage);
    if (step.stop === 'refusal') state.refused = true;
    // Entrada cortada no limite de tokens pode parecer válida: não roda. Recusa nunca roda.
    const runnable = allowTools && step.stop === 'tool_use';
    return runnable ? step.toolCalls : [];
  }

  private async runTools(state: RunState, calls: readonly ModelToolCall[]) {
    const { emit } = state.request;
    const results = [];
    for (const call of calls) {
      const context = toolContext(state);
      const outcome = await this.toolkit.run(call.name, call.input, context);
      emit({ type: 'step', tool: outcome.name, label: outcome.label });
      if (outcome.ok && outcome.card) {
        emit({ type: 'card', kind: outcome.card, data: outcome.output });
      }
      results.push(state.record(call, outcome));
    }
    return results;
  }
}

/** Evidência das ferramentas: saídas desta execução e perguntas do dono da janela, nunca respostas do modelo. */
function toolContext(state: RunState): ToolRunContext {
  const { user, messages } = state.request;
  const questions = messages
    .filter((message) => message.role === 'USER')
    .map((message) => message.content);
  const evidence = { toolOutputs: state.toolOutputs, cardTexts: [], questions };
  return { user, evidence };
}

function trace(state: RunState): RunTrace {
  return { usages: state.usages, toolCalls: state.toolCalls };
}

/** Texto final: fica, ou vira o aviso fixo (recusa, sem texto, R$ sem fonte). */
function finish(state: RunState): RunResult {
  const written = state.text.trim();
  const notice = noticeFor(state, written);
  const sources = state.sources;
  if (notice === null) {
    const answer = { text: written, originalText: null, sources };
    return { status: 'COMPLETED', answer, trace: trace(state) };
  }
  state.request.emit({ type: 'replace', text: notice });
  const answer = { text: notice, originalText: written || null, sources };
  return { status: 'REPLACED', answer, trace: trace(state) };
}

function noticeFor(state: RunState, written: string): string | null {
  if (state.refused) return REFUSAL_NOTICE;
  if (!written) return INCOMPLETE_NOTICE;
  const texts = state.request.messages.map((message) => message.content);
  const evidence = { toolOutputs: state.toolOutputs, texts };
  return ungroundedAmounts(written, evidence).length > 0
    ? UNGROUNDED_NOTICE
    : null;
}

function failure(
  state: RunState,
  code: AssistantErrorCode | null,
  detail: string,
): RunResult {
  return { status: 'FAILED', code, detail, trace: trace(state) };
}

function failureCode(error: unknown): AssistantErrorCode {
  return error instanceof ModelError ? error.code : 'PROVIDER_UNAVAILABLE';
}

/** Para o log: o detalhe do adaptador (status e tipo) ou só o nome do erro, nunca a mensagem. */
function describe(error: unknown): string {
  if (error instanceof ModelError) return error.detail;
  return error instanceof Error ? error.name : typeof error;
}
