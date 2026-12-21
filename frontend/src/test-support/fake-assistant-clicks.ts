// Rotas de clique do assistente em memória: refino, rastro, apelidos e perguntas salvas (como o backend:
// mensagem, apelido ou atalho que não existe = 404; o 9º atalho = 409).
import { ApiError, type HttpMethod } from '../api/api-client';
import type { AnswerCard } from '../api/assistant-card-types';
import type {
  AliasView,
  AssistantMessage,
  AssistantRole,
  ConversationDetail,
  CreateShortcutBody,
  RefineBody,
  RememberAliasBody,
  ShortcutView,
  TraceView,
} from '../api/assistant-types';
import { SALES_CARD, savedMessage } from './fake-assistant-cards';

/** O que as rotas de clique leem das conversas (o `FakeAssistantData`). */
export interface FakeConversationStore {
  conversations: ConversationDetail[];
  now: string;
  find(id: number): ConversationDetail;
}

const EMPTY_TRACE: TraceView = { run: null, steps: [] };

const MAX_SHORTCUTS = 8;

/** Estado e regras das rotas de clique. */
export class FakeAssistantClicks {
  aliases: AliasView[] = [];
  shortcuts: ShortcutView[] = [];
  traces: Record<number, TraceView> = {};
  /** O que a próxima resposta de clique (refino, pergunta salva) traz. */
  answer: { content: string; cards: AnswerCard[] } = {
    content: 'Vendas de cocas · novembro',
    cards: [SALES_CARD],
  };
  /** Recusa do próximo clique (ex.: 404 "consulta antiga"); nula = responde. */
  rejection: ApiError | null = null;
  /** Segura a resposta do refino até a promessa cumprir (para ver os botões desligados). */
  hold: Promise<void> | null = null;
  /** O apelido que "Lembrar que…" grava. */
  learnable: Omit<AliasView, 'id'> = {
    kind: 'PRODUCT',
    alias: 'leite ninho',
    items: [
      { id: 24, name: 'Leite em Pó', category: 'Mercearia', active: true },
    ],
  };
  private nextId = 100;
  private readonly store: FakeConversationStore;

  constructor(store: FakeConversationStore) {
    this.store = store;
  }

  refine(
    messageId: number,
    _body: RefineBody,
  ): AssistantMessage | Promise<AssistantMessage> {
    const conversation = this.conversationOf(messageId);
    this.throwRejection();
    const answer = () => this.answerIn(conversation, messageId);
    return this.hold ? this.hold.then(answer) : answer();
  }

  trace(messageId: number): TraceView {
    this.conversationOf(messageId);
    return this.traces[messageId] ?? EMPTY_TRACE;
  }

  learn(body: RememberAliasBody): AliasView {
    this.conversationOf(body.messageId);
    this.throwRejection();
    const alias = { id: this.nextId++, ...this.learnable };
    this.aliases.push(alias);
    return alias;
  }

  forget(id: number): void {
    if (!this.aliases.some((alias) => alias.id === id))
      throw new ApiError(404, `Apelido ${id} não encontrado`);
    this.aliases = this.aliases.filter((alias) => alias.id !== id);
  }

  pin(body: CreateShortcutBody): ShortcutView {
    this.conversationOf(body.messageId);
    if (this.shortcuts.length >= MAX_SHORTCUTS)
      throw new ApiError(
        409,
        `Já há ${this.shortcuts.length} perguntas salvas: esperado no máximo 8; apague uma antes de fixar outra`,
      );
    const label = body.label ?? 'Vendas de cocas · esta semana';
    const shortcut = { id: this.nextId++, label, tool: 'get_product_sales' };
    this.shortcuts.push(shortcut);
    return shortcut;
  }

  rename(id: number, label: string): ShortcutView {
    const shortcut = this.shortcut(id);
    shortcut.label = label;
    return shortcut;
  }

  unpin(id: number): void {
    this.shortcut(id);
    this.shortcuts = this.shortcuts.filter((item) => item.id !== id);
  }

  /** A pergunta salva grava o rótulo como pergunta e responde sem modelo; devolve só a resposta. */
  run(id: number, conversationId: number): AssistantMessage {
    const { label } = this.shortcut(id);
    const conversation = this.store.find(conversationId);
    this.throwRejection();
    this.append(conversation, 'USER', label);
    return this.answerIn(conversation, null);
  }

  private shortcut(id: number): ShortcutView {
    const found = this.shortcuts.find((item) => item.id === id);
    if (!found) throw new ApiError(404, `Pergunta salva ${id} não encontrada`);
    return found;
  }

  private conversationOf(messageId: number): ConversationDetail {
    const found = this.store.conversations.find((conversation) =>
      conversation.messages.some((message) => message.id === messageId),
    );
    if (!found) throw new ApiError(404, `Mensagem ${messageId} não encontrada`);
    return found;
  }

  private throwRejection(): void {
    const rejection = this.rejection;
    this.rejection = null;
    if (rejection) throw rejection;
  }

  private answerIn(
    conversation: ConversationDetail,
    refineOf: number | null,
  ): AssistantMessage {
    const { content, cards } = this.answer;
    return this.append(conversation, 'ASSISTANT', content, { cards, refineOf });
  }

  private append(
    conversation: ConversationDetail,
    role: AssistantRole,
    content: string,
    extra: Partial<AssistantMessage> = {},
  ): AssistantMessage {
    const id = this.nextId++;
    const createdAt = this.store.now;
    const message = savedMessage({ id, role, content, createdAt, ...extra });
    conversation.messages.push(message);
    return message;
  }
}

type ClickRoute = {
  method: HttpMethod;
  path: RegExp;
  answer: (clicks: FakeAssistantClicks, id: number, body: unknown) => unknown;
};

const CLICK_ROUTES: ClickRoute[] = [
  {
    method: 'POST',
    path: /^\/assistant\/messages\/(\d+)\/refine$/,
    answer: (clicks, id, body) => clicks.refine(id, body as RefineBody),
  },
  {
    method: 'GET',
    path: /^\/assistant\/messages\/(\d+)\/trace$/,
    answer: (clicks, id) => clicks.trace(id),
  },
  {
    method: 'GET',
    path: /^\/assistant\/aliases$/,
    // Cópia, como a rede entrega: a lista mutada no lugar não muda a referência para o React.
    answer: (clicks) => [...clicks.aliases],
  },
  {
    method: 'POST',
    path: /^\/assistant\/aliases$/,
    answer: (clicks, _id, body) => clicks.learn(body as RememberAliasBody),
  },
  {
    method: 'DELETE',
    path: /^\/assistant\/aliases\/(\d+)$/,
    answer: (clicks, id) => clicks.forget(id),
  },
  {
    method: 'GET',
    path: /^\/assistant\/shortcuts$/,
    // Cópia, como a rede entrega: a lista mutada no lugar não muda a referência para o React.
    answer: (clicks) => [...clicks.shortcuts],
  },
  {
    method: 'POST',
    path: /^\/assistant\/shortcuts$/,
    answer: (clicks, _id, body) => clicks.pin(body as CreateShortcutBody),
  },
  {
    method: 'PATCH',
    path: /^\/assistant\/shortcuts\/(\d+)$/,
    answer: (clicks, id, body) =>
      clicks.rename(id, (body as { label: string }).label),
  },
  {
    method: 'DELETE',
    path: /^\/assistant\/shortcuts\/(\d+)$/,
    answer: (clicks, id) => clicks.unpin(id),
  },
  {
    method: 'POST',
    path: /^\/assistant\/shortcuts\/(\d+)\/run$/,
    answer: (clicks, id, body) =>
      clicks.run(id, (body as { conversationId: number }).conversationId),
  },
];

/**
 * Rota de clique do assistente, ou `undefined` quando o caminho não é de clique.
 *
 * @example fakeAssistantClickRoute(clicks, 'GET', '/assistant/aliases', {}) // []
 */
export function fakeAssistantClickRoute(
  clicks: FakeAssistantClicks,
  method: HttpMethod,
  path: string,
  body: unknown,
): { answer: unknown } | undefined {
  for (const route of CLICK_ROUTES) {
    const match = route.method === method ? route.path.exec(path) : null;
    if (match) return { answer: route.answer(clicks, Number(match[1]), body) };
  }
  return undefined;
}
