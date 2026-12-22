// Formatos das conversas do assistente que atravessam camadas (persistência, serviço, rotas, janela do modelo).
import type { AnswerCard } from './answer-parts.js';

export type MessageRole = 'USER' | 'ASSISTANT';

/** Ferramenta citada no "De onde veio" de uma resposta. */
export type MessageSource = { tool: string; label: string };

export type ConversationMessage = {
  id: number;
  role: MessageRole;
  content: string;
  sources: MessageSource[];
  /** Cartões gravados com a resposta: voltam iguais ao reabrir a conversa. */
  cards: AnswerCard[];
  /** Valores R$ marcados "não conferido". */
  unverified: string[];
  runId: number | null;
  /** Mensagem de origem, quando a resposta nasceu de um clique (refino, pergunta salva). */
  refineOf: number | null;
  createdAt: Date;
};

/** Por onde a conversa entrou: a aba Assistente ou o bot do WhatsApp. */
export type ConversationChannel = 'TAB' | 'WHATSAPP';

export type ConversationSummary = {
  id: number;
  /** Primeira pergunta (até 60 caracteres); nulo até a primeira pergunta. */
  title: string | null;
  channel: ConversationChannel;
  lastMessageAt: Date;
};

export type ConversationDetail = ConversationSummary & {
  messages: ConversationMessage[];
};

/** Resposta a gravar: o texto mostrado e, quando trocado pelo aviso ou limpo da marca do cartão, o original do modelo. */
export type SavedAnswer = {
  content: string;
  originalContent: string | null;
  sources: MessageSource[];
  cards: AnswerCard[];
  unverified: string[];
  runId: number | null;
  refineOf: number | null;
};

/** O que o refino e os canais sem tela precisam de uma resposta gravada (só do dono da conversa). */
export type StoredAnswer = {
  id: number;
  conversationId: number;
  content: string;
  cards: AnswerCard[];
  unverified: string[];
  runId: number | null;
};
