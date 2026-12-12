// Registro do modelo do assistente (Tarefa 1 do plano 2026-12-10-assistente-etapa-1, modelo do Synapse):
// modelo e chave vêm só do ambiente; sem chave o assistente fica desligado em vez de quebrar a API.
// A chave fica aqui e no adaptador; status, log, prompt e front nunca a recebem.

/** Haiku 5.5: escolhido em 11/12 (US$ 5 de crédito pré-pago no Console como teto de gasto). */
export const DEFAULT_ASSISTANT_MODEL = 'claude-haiku-5-5';

/** Token Nest das configurações lidas do ambiente na subida. */
export const ASSISTANT_MODEL_SETTINGS = 'ASSISTANT_MODEL_SETTINGS';

export type AssistantModelSettings =
  | { enabled: false; model: string }
  | { enabled: true; model: string; apiKey: string };

export type AssistantStatus = { enabled: boolean; model: string };

type AssistantEnv = {
  ANTHROPIC_API_KEY?: string;
  ASSISTANT_MODEL?: string;
};

const filled = (value: string | undefined): string | undefined =>
  value?.trim() || undefined;

/**
 * Lê modelo e chave do ambiente. O adaptador deve passar a `apiKey` explícita ao SDK: sem ela o
 * `new Anthropic()` cai num perfil do `ant auth login` da máquina, e aqui "sem chave" quer dizer desligado.
 *
 * @example readModelSettings(process.env) // { enabled: false, model: 'claude-haiku-5-5' }
 */
export function readModelSettings(env: AssistantEnv): AssistantModelSettings {
  const model = filled(env.ASSISTANT_MODEL) ?? DEFAULT_ASSISTANT_MODEL;
  const apiKey = filled(env.ANTHROPIC_API_KEY);
  return apiKey ? { enabled: true, model, apiKey } : { enabled: false, model };
}

/**
 * O que `GET /assistant/status` mostra: ligado e modelo, nunca a chave.
 *
 * @example assistantStatusOf(settings) // { enabled: true, model: 'claude-haiku-5-5' }
 */
export function assistantStatusOf(
  settings: AssistantModelSettings,
): AssistantStatus {
  return { enabled: settings.enabled, model: settings.model };
}
