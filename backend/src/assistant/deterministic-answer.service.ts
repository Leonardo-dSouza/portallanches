import { HttpException, Inject, Injectable } from '@nestjs/common';
import type { SessionUser } from '../auth/session-user.js';
import { CLOCK, type Clock } from '../common/clock.js';
import {
  ASSISTANT_LOG,
  assistantFailureEntry,
  assistantLogEntry,
  type AssistantLog,
} from './assistant-log.js';
import { assistantRejection, toolRejection } from './assistant-errors.js';
import type { AnswerEvidence } from './contracts/answer-parts.js';
import type {
  FinishedRun,
  RecentRun,
  RunStepRecord,
} from './contracts/assistant-run.js';
import type {
  ConversationMessage,
  SavedAnswer,
} from './contracts/conversation.js';
import { answerCardOf } from './domain/answer-card.js';
import { isBusy, STALE_RUN_MS } from './domain/assistant-quota.js';
import { cardText } from './domain/card-text.js';
import { conversationTitle } from './domain/conversation-title.js';
import {
  ASSISTANT_REPOSITORY,
  type AssistantRepository,
} from './persistence/assistant-repository.js';
import {
  AssistantToolkit,
  type ToolOutcome,
} from './toolkit/assistant-toolkit.js';

/** Uma consulta refeita sem o modelo: a ferramenta e a entrada já prontas. */
export type DeterministicRequest = {
  conversationId: number;
  tool: string;
  input: unknown;
  /** Pergunta salva: o rótulo entra como pergunta do dono. Refino: null (só a resposta nova). */
  question: string | null;
  /** Mensagem de origem do clique. */
  refineOf: number | null;
  model: 'refine' | 'shortcut';
};

/** Conteúdo quando a ferramenta respondeu sem tabela (nunca vazio: risco 12, o front antigo mostra texto). */
export const NOTHING_TO_SHOW = 'Nada para mostrar nessa consulta.';

// Sem modelo não há conversa a conferir: nem o `calcular` roda por aqui (cartão de conta não tem botão).
const EMPTY_EVIDENCE: AnswerEvidence = {
  toolOutputs: [],
  cardTexts: [],
  questions: [],
};

type OpenRun = { runId: number; userId: number; startedAt: Date };
type ToolSuccess = Extract<ToolOutcome, { ok: true }>;

function toolStepOf(
  request: DeterministicRequest,
  outcome: ToolOutcome,
  durationMs: number,
): RunStepRecord {
  return {
    index: 0,
    kind: 'TOOL',
    tool: request.tool,
    input: request.input,
    output: outcome.ok ? outcome.output : { error: outcome.error },
    outcome: outcome.ok ? 'ok' : 'error',
    durationMs,
    inputTokens: 0,
    outputTokens: 0,
    cachedTokens: 0,
  };
}

/** A resposta só com o cartão: o conteúdo é o texto do cartão (janela do modelo, front antigo, WhatsApp). */
function savedAnswerOf(
  request: DeterministicRequest,
  runId: number,
  outcome: ToolSuccess,
): SavedAnswer {
  const card =
    outcome.card && answerCardOf(outcome.card, { runId, stepIndex: 0 });
  return {
    content: card ? cardText(card) : NOTHING_TO_SHOW,
    originalContent: null,
    sources: [{ tool: outcome.name, label: outcome.label }],
    cards: card ? [card] : [],
    unverified: [],
    runId,
    refineOf: request.refineOf,
  };
}

/** Fecho de uma execução sem modelo: um passo, sem tokens e custo 0. */
function finishedOf(
  request: DeterministicRequest,
  outcome: ToolOutcome,
  startedAt: Date,
  finishedAt: Date,
): FinishedRun {
  const result = outcome.ok ? 'ok' : 'error';
  return {
    status: outcome.ok ? 'COMPLETED' : 'FAILED',
    stepCount: 1,
    toolCalls: [{ name: request.tool, input: request.input, outcome: result }],
    inputTokens: 0,
    outputTokens: 0,
    cachedTokens: 0,
    costMicroUsd: 0,
    durationMs: finishedAt.getTime() - startedAt.getTime(),
    errorCode: null,
    unverifiedCount: 0,
    finishedAt,
  };
}

/**
 * Caminho sem modelo (refino e pergunta salva): abre a execução `provider: 'none'` sob a trava de uma por vez
 * (sem a cota do dia), roda a ferramenta, grava o passo, a resposta só com o cartão e o fecho com custo 0.
 *
 * @example await answers.answer(admin, { conversationId: 3, tool: 'get_stock_status', input: { filtro: 'todos' }, question: 'Estoque', refineOf: null, model: 'shortcut' })
 */
@Injectable()
export class DeterministicAnswerService {
  constructor(
    @Inject(AssistantToolkit) private readonly toolkit: AssistantToolkit,
    @Inject(ASSISTANT_REPOSITORY)
    private readonly repository: AssistantRepository,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(ASSISTANT_LOG) private readonly log: AssistantLog,
  ) {}

  async answer(
    user: SessionUser,
    request: DeterministicRequest,
  ): Promise<ConversationMessage> {
    const startedAt = this.clock();
    const runId = await this.startRun(user.id, request, startedAt);
    const run = { runId, userId: user.id, startedAt };
    try {
      return await this.respond(user, request, run);
    } catch (error) {
      // Recusa da ferramenta já fechou a execução; o resto é o banco: fica RUNNING e vira morta em 2 min.
      if (!(error instanceof HttpException)) {
        this.log(assistantFailureEntry({ runId, userId: user.id }, error));
      }
      throw error;
    }
  }

  /** Refino não chama o modelo nem gasta: só respeita "uma por vez" (risco 9). */
  private startRun(
    userId: number,
    request: DeterministicRequest,
    at: Date,
  ): Promise<number> {
    const since = new Date(at.getTime() - STALE_RUN_MS);
    const guard = (runs: RecentRun[]) => {
      if (isBusy(runs, at)) throw assistantRejection('ASSISTANT_BUSY');
    };
    const { conversationId, model } = request;
    const opened = {
      userId,
      conversationId,
      provider: 'none',
      model,
      startedAt: at,
    };
    return this.repository.startRunExclusive(opened, since, guard);
  }

  private async respond(
    user: SessionUser,
    request: DeterministicRequest,
    run: OpenRun,
  ): Promise<ConversationMessage> {
    const outcome = await this.runTool(user, request, run.runId);
    if (!outcome.ok) {
      await this.finish(run, request, outcome);
      throw toolRejection(outcome);
    }
    // A pergunta salva só grava depois que a leitura deu certo: recusada, não fica pergunta sem resposta.
    if (request.question !== null) {
      await this.addQuestion(request.conversationId, request.question);
    }
    const message = await this.save(request, run.runId, outcome);
    await this.finish(run, request, outcome);
    return message;
  }

  private async addQuestion(
    conversationId: number,
    content: string,
  ): Promise<void> {
    const title = conversationTitle(content);
    const at = this.clock();
    await this.repository.addQuestion(conversationId, { content, title, at });
  }

  private async runTool(
    user: SessionUser,
    request: DeterministicRequest,
    runId: number,
  ): Promise<ToolOutcome> {
    const started = this.clock().getTime();
    const context = { user, evidence: EMPTY_EVIDENCE };
    const outcome = await this.toolkit.run(
      request.tool,
      request.input,
      context,
    );
    const durationMs = this.clock().getTime() - started;
    await this.repository.addSteps(runId, [
      toolStepOf(request, outcome, durationMs),
    ]);
    return outcome;
  }

  private async save(
    request: DeterministicRequest,
    runId: number,
    outcome: ToolSuccess,
  ): Promise<ConversationMessage> {
    const { originalContent: _none, ...answer } = savedAnswerOf(
      request,
      runId,
      outcome,
    );
    const at = this.clock();
    const saved = { ...answer, originalContent: null, at };
    const id = await this.repository.addAnswer(request.conversationId, saved);
    return { id, role: 'ASSISTANT', ...answer, createdAt: at };
  }

  private async finish(
    run: OpenRun,
    request: DeterministicRequest,
    outcome: ToolOutcome,
  ): Promise<void> {
    const finished = finishedOf(request, outcome, run.startedAt, this.clock());
    await this.repository.finishRun(run.runId, finished);
    const detail = outcome.ok ? null : outcome.cause;
    const ids = { runId: run.runId, userId: run.userId };
    this.log(assistantLogEntry(ids, finished, detail));
  }
}
