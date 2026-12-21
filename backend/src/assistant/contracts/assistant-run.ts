/** Estado de uma execução (tabela `assistant_runs`). */
export type RunStatus = 'RUNNING' | 'COMPLETED' | 'REPLACED' | 'FAILED';

/** O mínimo de uma execução recente para a cota: estado, início e provedor (`none` = sem modelo). */
export type RecentRun = {
  status: RunStatus;
  startedAt: Date;
  provider: string;
};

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
  /** Valores marcados "não conferido" (Etapa 1.5: medir se o aviso aparece demais). */
  unverifiedCount: number;
  finishedAt: Date;
};

/** Um passo do rastro: chamada ao modelo (tokens) ou ferramenta (entrada e saída inteiras). */
export type RunStepRecord = {
  index: number;
  kind: 'MODEL' | 'TOOL';
  tool: string | null;
  input: unknown;
  output: unknown;
  outcome: 'ok' | 'error' | null;
  durationMs: number;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
};

/** Painel "Rastro" de uma resposta: a execução (custo, tokens) e os passos na ordem. */
export type TraceView = {
  run: {
    model: string;
    provider: string;
    status: RunStatus;
    durationMs: number | null;
    inputTokens: number;
    outputTokens: number;
    cachedTokens: number;
    costMicroUsd: number;
    unverifiedCount: number;
  } | null;
  steps: RunStepRecord[];
};
