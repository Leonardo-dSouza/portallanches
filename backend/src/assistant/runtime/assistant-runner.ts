import {
  ASSISTANT_INSTRUCTIONS,
  INCOMPLETE_NOTICE,
  REFUSAL_NOTICE,
} from '../constants/assistant-instructions.js';
import type { AnswerCard, AnswerEvidence } from '../contracts/answer-parts.js';
import {
  ModelError,
  type AssistantModel,
  type ModelToolCall,
  type ModelTurn,
} from '../contracts/assistant-model.js';
import type {
  AssistantErrorCode,
  RunStepRecord,
} from '../contracts/assistant-run.js';
import type { MessageSource } from '../contracts/conversation.js';
import type { TokenUsage } from '../contracts/token-usage.js';
import { unverifiedValues } from '../domain/answer-check.js';
import { assistantContext } from '../domain/assistant-context.js';
import { cardText } from '../domain/card-text.js';
import { withoutCardMark } from '../domain/conversation-window.js';
import type { AssistantToolkit } from '../toolkit/assistant-toolkit.js';
import { RunState, type RunRequest, type ToolCallRecord } from './run-state.js';

export type RunLimits = { maxSteps: number; timeoutMs: number };

/** 6 passos (o último sem ferramentas) e 60 s por resposta (plano, "Minhas escolhas"). */
export const RUN_LIMITS: RunLimits = { maxSteps: 6, timeoutMs: 60_000 };

export type RunTrace = {
  usages: TokenUsage[];
  toolCalls: ToolCallRecord[];
  steps: RunStepRecord[];
};

export type RunAnswer = {
  /** O texto que fica na conversa (o aviso, quando trocado). */
  text: string;
  /** O texto do modelo quando foi trocado pelo aviso; nulo quando ficou. */
  originalText: string | null;
  sources: MessageSource[];
  cards: AnswerCard[];
  /** Valores sem fonte, marcados "não conferido" (a resposta fica). */
  unverified: string[];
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
 * Laço manual de passos (não o Tool Runner do SDK): emite `step` e `card` a cada ferramenta, corta no 6º passo,
 * cancela quando a aba fecha ou passa de 60 s, grava cada passo no rastro e marca os valores sem fonte.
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
    const { today, channel } = state.request;
    return this.model.open({
      instructions: ASSISTANT_INSTRUCTIONS,
      context: assistantContext(today, channel),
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
    const started = performance.now();
    const step = await turn.step({ allowTools, signal, onText });
    state.recordModelStep(step.usage, elapsedSince(started));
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
      const context = { user: state.request.user, evidence: evidenceOf(state) };
      const started = performance.now();
      const outcome = await this.toolkit.run(call.name, call.input, context);
      results.push(state.record(call, outcome, elapsedSince(started)));
      emit({ type: 'step', tool: outcome.name, label: outcome.label });
      if (outcome.ok && outcome.card) {
        emit({ type: 'card', card: state.addCard(outcome.card) });
      }
    }
    return results;
  }
}

const elapsedSince = (started: number): number =>
  Math.round(performance.now() - started);

/**
 * Evidência desta execução: saídas das ferramentas, cartões da janela e os novos, perguntas do dono. Nunca o
 * texto do modelo (risco 2 da Etapa 1.5). Vale para `calcular` e para a conferência do texto final.
 */
function evidenceOf(state: RunState): AnswerEvidence {
  const { questions, cardTexts } = state.request;
  const shown = state.cards.map(cardText);
  return {
    toolOutputs: state.toolOutputs,
    cardTexts: [...cardTexts, ...shown],
    questions,
  };
}

function trace(state: RunState): RunTrace {
  return {
    usages: state.usages,
    toolCalls: state.toolCalls,
    steps: state.steps,
  };
}

/** Texto final: fica (com os valores sem fonte marcados) ou, em recusa e resposta vazia, vira o aviso fixo. */
function finish(state: RunState): RunResult {
  const original = state.text.trim();
  const written = withoutCardMark(original);
  const notice = noticeFor(state, written);
  const text = notice ?? written;
  const replaced = text !== original;
  if (replaced) state.request.emit({ type: 'replace', text });
  const { sources, cards } = state;
  const answer = {
    text,
    originalText: replaced ? original || null : null,
    sources,
    cards,
    unverified: notice === null ? unverifiedIn(state, written) : [],
  };
  const status = notice === null ? 'COMPLETED' : 'REPLACED';
  return { status, answer, trace: trace(state) };
}

const unverifiedIn = (state: RunState, written: string): string[] =>
  unverifiedValues(written, evidenceOf(state), state.cards.length > 0);

function noticeFor(state: RunState, written: string): string | null {
  if (state.refused) return REFUSAL_NOTICE;
  return written ? null : INCOMPLETE_NOTICE;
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
