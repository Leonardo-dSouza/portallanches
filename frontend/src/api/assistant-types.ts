// Formatos das rotas /assistant/* (backend/src/assistant/contracts/). Datas chegam como texto ISO.
import type { AnswerCard, ItemKind, ItemRef } from './assistant-card-types';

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
  /** Cartões gravados com a resposta: voltam iguais ao reabrir a conversa. */
  cards: AnswerCard[];
  /** Valores marcados "não conferido". */
  unverified: string[];
  runId: number | null;
  /** Mensagem de origem, quando a resposta nasceu de um clique (refino, pergunta salva). */
  refineOf: number | null;
  createdAt: string;
}

/** De onde a conversa veio: esta aba ou o bot do WhatsApp. */
export type ConversationChannel = 'TAB' | 'WHATSAPP';

export interface ConversationSummary {
  id: number;
  /** Primeira pergunta (até 60 caracteres); nulo até a primeira pergunta. */
  title: string | null;
  channel: ConversationChannel;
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
  | { type: 'card'; card: AnswerCard }
  | { type: 'replace'; text: string }
  | {
      type: 'done';
      messageId: number;
      sources: MessageSource[];
      unverified: string[];
    }
  | { type: 'error'; code: AssistantErrorCode; message: string };

/** Clique num botão de cartão; "Outro período…" leva as datas. */
export interface RefineBody {
  cardIndex: number;
  optionId: string;
  periodo?: { de: string; ate: string };
}

export type RunStatus = 'RUNNING' | 'COMPLETED' | 'REPLACED' | 'FAILED';

/** Um passo do rastro: chamada ao modelo (tokens) ou ferramenta (entrada e saída inteiras). */
export interface TraceStep {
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
}

/** Painel "Rastro" de uma resposta: a execução (custo, tokens) e os passos na ordem. */
export interface TraceView {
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
  steps: TraceStep[];
}

/** Apelido ensinado pelo dono, com os itens válidos que ele aponta. */
export interface AliasView {
  id: number;
  kind: ItemKind;
  alias: string;
  items: ItemRef[];
}

/** O clique em "Lembrar que …" de um cartão. */
export interface RememberAliasBody {
  messageId: number;
  cardIndex: number;
  optionId: string;
}

/** Pergunta salva (botão acima do campo da pergunta). */
export interface ShortcutView {
  id: number;
  label: string;
  tool: string;
}

export interface CreateShortcutBody {
  messageId: number;
  cardIndex: number;
  label?: string;
}
