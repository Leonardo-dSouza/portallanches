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
