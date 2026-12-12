/** Estado de uma execução (tabela `assistant_runs`). */
export type RunStatus = 'RUNNING' | 'COMPLETED' | 'REPLACED' | 'FAILED';

/** O mínimo de uma execução recente para a cota: estado e início. */
export type RecentRun = { status: RunStatus; startedAt: Date };

/** Códigos estáveis do stream e das respostas 429; a mensagem do provedor nunca sai. */
export type AssistantErrorCode =
  | 'ASSISTANT_DISABLED'
  | 'ASSISTANT_BUSY'
  | 'ASSISTANT_DAILY_LIMIT'
  | 'PROVIDER_LIMIT'
  | 'PROVIDER_NO_CREDIT'
  | 'PROVIDER_UNAVAILABLE'
  | 'ASSISTANT_TIMEOUT';

/** O que o registro guarda de cada chamada de ferramenta: nome, entrada e se deu certo. Nunca o resultado. */
export type ToolCallRecord = {
  name: string;
  input: unknown;
  outcome: 'ok' | 'error';
};

export type NewRun = {
  userId: number;
  conversationId: number;
  provider: string;
  model: string;
};

/** Fecho de uma execução. Tokens: entrada sem cache (inclui a escrita do cache), saída e leitura do cache. */
export type FinishedRun = {
  status: Exclude<RunStatus, 'RUNNING'>;
  stepCount: number;
  toolCalls: ToolCallRecord[];
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  costMicroUsd: number;
  durationMs: number;
  errorCode: AssistantErrorCode | null;
  finishedAt: Date;
};
