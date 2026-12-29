// Contrato público do assistente (2026-12-22): o que outro canal, como o WhatsApp, pode usar daqui. As regras da
// resposta (cota, conferência, refino) continuam todas neste módulo; o canal só entrega texto e devolve a escolha.
import type { SessionUser } from '../auth/session-user.js';

// O registro de mensagens do canal vence junto com as conversas.
export { idleCutoff } from './domain/conversation-retention.js';
// Entre as partes de uma linha de `cardTexts`: o canal usa para dar a forma dele à tabela.
export { CARD_SEPARATOR } from './domain/card-format.js';

export const ASSISTANT_CHAT = Symbol('ASSISTANT_CHAT');

/** A resposta de onde veio o menu não existe mais. */
export const STALE_QUERY_TEXT = 'Consulta antiga: pergunte de novo.';

/** Opção que o canal mostra numerada: "Ver detalhes" ou um refino. */
export type ChatMenuEntry = {
  label: string;
  cardIndex: number;
  optionId: string;
};

export type ChatAnswer = {
  kind: 'answer';
  messageId: number;
  /** Nulo quando a resposta é só o cartão (nasceu de uma escolha do menu). */
  sentence: string | null;
  /** Vazio quando há frase: a tabela traz mais do que foi perguntado e só vai com "Ver detalhes". */
  cardTexts: string[];
  /** Valores R$ sem fonte, para o canal marcar "não conferido". */
  unverified: string[];
  menu: ChatMenuEntry[];
};

/** Texto fixo no lugar da resposta (limite do dia, IA fora, consulta antiga). */
export type ChatNotice = { kind: 'notice'; text: string };

export interface AssistantChat {
  /** Pergunta na conversa do WhatsApp do usuário. */
  ask(user: SessionUser, question: string): Promise<ChatAnswer | ChatNotice>;
  /** Opções da resposta, na ordem dos números; `null` se ela não existe mais, vazio se não tem opções. */
  menuOf(user: SessionUser, answerId: number): Promise<ChatMenuEntry[] | null>;
  /** Refaz a consulta da resposta com a opção escolhida, sem chamar a IA. */
  choose(
    user: SessionUser,
    answerId: number,
    entry: ChatMenuEntry,
  ): Promise<ChatAnswer | ChatNotice>;
  /** Na subida do servidor: fecha execuções interrompidas e apaga conversas paradas há mais de 90 dias. */
  recover(): Promise<void>;
}

export const SUPPLY_FINDER = Symbol('SUPPLY_FINDER');

/** O insumo de que a pessoa falou, pela mesma análise de nomes do assistente e sem IA. */
export interface SupplyFinder {
  /**
   * `chosen` só com nome completo, apelido ensinado, ou nome com tamanho que serve para um único insumo. Palavra
   * genérica nunca escolhe: vem em `options`, na ordem de `among`.
   */
  find(
    text: string,
    among: readonly { id: number }[],
  ): Promise<{ chosen: number | null; options: number[] }>;
}
