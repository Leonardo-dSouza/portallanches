// Formatos das rotas /assistant/* (backend/src/assistant/contracts/). Datas chegam como texto ISO.

export interface AssistantStatus {
  enabled: boolean;
  model: string;
}

/** Ferramenta citada no "De onde veio" de uma resposta. */
export interface MessageSource {
  tool: string;
  label: string;
}

export type AssistantRole = 'USER' | 'ASSISTANT';

export interface AssistantMessage {
  id: number;
  role: AssistantRole;
  content: string;
  sources: MessageSource[];
  createdAt: string;
}

export interface ConversationSummary {
  id: number;
  /** Primeira pergunta (até 60 caracteres); nulo até a primeira pergunta. */
  title: string | null;
  lastMessageAt: string;
}

export interface ConversationDetail extends ConversationSummary {
  messages: AssistantMessage[];
}

export type Weekday =
  'domingo' | 'segunda' | 'terca' | 'quarta' | 'quinta' | 'sexta' | 'sabado';

/** Um dia da previsão: as noites que entraram na média e a média (nula sem histórico). */
export interface ForecastDay {
  businessDate: string;
  weekday: Weekday;
  samples: { businessDate: string; quantity: number }[];
  average: number | null;
}

/** A conta inteira de "quanto pedir" (`forecast_supply_order`), mostrada no cartão. */
export interface SupplyForecast {
  supplyId: number;
  supplyName: string;
  countUnit: string;
  days: ForecastDay[];
  expected: number;
  marginPercent: number;
  withMargin: number;
  balance: number;
  balanceKnown: boolean;
  toOrder: number;
}

export type AssistantErrorCode =
  | 'ASSISTANT_DISABLED'
  | 'ASSISTANT_BUSY'
  | 'ASSISTANT_DAILY_LIMIT'
  | 'PROVIDER_LIMIT'
  | 'PROVIDER_NO_CREDIT'
  | 'PROVIDER_UNAVAILABLE'
  | 'ASSISTANT_TIMEOUT';

/** Eventos do stream da pergunta, na ordem: step/delta/card repetem, replace talvez, done ou error no fim. */
export type AssistantStreamEvent =
  | { type: 'step'; tool: string; label: string }
  | { type: 'delta'; text: string }
  | { type: 'card'; kind: 'forecast'; data: SupplyForecast }
  | { type: 'replace'; text: string }
  | { type: 'done'; messageId: number; sources: MessageSource[] }
  | { type: 'error'; code: AssistantErrorCode; message: string };
