import type { FinishedRun } from './contracts/assistant-run.js';

/**
 * Uma linha por resposta no log do contêiner. Só ids, estado, nomes das ferramentas, tokens, custo e duração:
 * nunca a pergunta, a resposta, a entrada ou o resultado de ferramenta (plano, "Segurança").
 */
export type AssistantLogEntry = {
  event: 'assistant_run';
  runId: number;
  userId: number;
  status: FinishedRun['status'];
  errorCode: FinishedRun['errorCode'];
  /** Status e tipo do erro do provedor, ou o nome do erro; nunca a mensagem. */
  detail: string | null;
  steps: number;
  tools: string[];
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  costMicroUsd: number;
  durationMs: number;
};

/**
 * Falha fora do runner (o banco, ao gravar a resposta ou o fecho): a execução fica RUNNING e conta como morta
 * depois de 2 min. Só o nome do erro: a mensagem do Prisma pode repetir os dados gravados (a pergunta).
 */
export type AssistantFailureEntry = {
  event: 'assistant_run_failed';
  runId: number;
  userId: number;
  error: string;
};

export type AssistantLog = (
  entry: AssistantLogEntry | AssistantFailureEntry,
) => void;

export const ASSISTANT_LOG = Symbol('ASSISTANT_LOG');

/**
 * JSON numa linha (`docker compose logs backend`), como o `jsonSecurityLog`.
 *
 * @example jsonAssistantLog({ event: 'assistant_run', runId: 3, status: 'COMPLETED', ... })
 */
export const jsonAssistantLog: AssistantLog = (entry) =>
  console.info(JSON.stringify({ ...entry, at: new Date().toISOString() }));

/** Monta a linha a partir do fecho gravado. */
export function assistantLogEntry(
  ids: { runId: number; userId: number },
  run: FinishedRun,
  detail: string | null,
): AssistantLogEntry {
  return {
    event: 'assistant_run',
    ...ids,
    status: run.status,
    errorCode: run.errorCode,
    detail,
    steps: run.stepCount,
    tools: run.toolCalls.map((call) => call.name),
    inputTokens: run.inputTokens,
    outputTokens: run.outputTokens,
    cachedTokens: run.cachedTokens,
    costMicroUsd: run.costMicroUsd,
    durationMs: run.durationMs,
  };
}

/**
 * Linha da falha fora do runner, com o nome do erro e nunca a mensagem.
 *
 * @example assistantFailureEntry({ runId: 7, userId: 1 }, new Error('x')) // { event: 'assistant_run_failed', error: 'Error', ... }
 */
export function assistantFailureEntry(
  ids: { runId: number; userId: number },
  error: unknown,
): AssistantFailureEntry {
  const name = error instanceof Error ? error.name : typeof error;
  return { event: 'assistant_run_failed', ...ids, error: name };
}
