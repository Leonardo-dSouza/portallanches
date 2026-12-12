// Formatos das conversas do assistente que atravessam camadas (persistência, serviço, rotas, janela do modelo).

export type MessageRole = 'USER' | 'ASSISTANT';

/** Ferramenta citada no "De onde veio" de uma resposta. */
export type MessageSource = { tool: string; label: string };

export type ConversationMessage = {
  id: number;
  role: MessageRole;
  content: string;
  sources: MessageSource[];
  createdAt: Date;
};

export type ConversationSummary = {
  id: number;
  /** Primeira pergunta (até 60 caracteres); nulo até a primeira pergunta. */
  title: string | null;
  lastMessageAt: Date;
};

export type ConversationDetail = ConversationSummary & {
  messages: ConversationMessage[];
};
