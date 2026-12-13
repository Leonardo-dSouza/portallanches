import { ApiError, type HttpMethod } from '../api/api-client';
import type {
  AssistantStatus,
  AssistantStreamEvent,
  ConversationDetail,
  ConversationSummary,
  SupplyForecast,
} from '../api/assistant-types';
import type { EventStreamOpener, SseEvent } from '../api/event-stream';

/** Previsão de pão para sexta 18/12: 40 esperados, 44 com a folga, 4 no estoque, pedir 40. */
export const PAO_FORECAST: SupplyForecast = {
  supplyId: 10,
  supplyName: 'Pão de hambúrguer',
  countUnit: 'un',
  days: [
    {
      businessDate: '2026-12-18',
      weekday: 'sexta',
      samples: [{ businessDate: '2026-12-11', quantity: 40 }],
      average: 40,
    },
  ],
  expected: 40,
  marginPercent: 10,
  withMargin: 44,
  balance: 4,
  balanceKnown: true,
  toOrder: 40,
};

const CONVERSATION_ROUTE = /^\/assistant\/conversations\/(\d+)$/;

/** Estado em memória das rotas `/assistant/*` (fora do `fake-api-client.ts`, que já é grande). */
export class FakeAssistantData {
  status: AssistantStatus = { enabled: true, model: 'claude-haiku-5-5' };
  conversations: ConversationDetail[] = [];
  now = '2026-12-16T22:00:00.000Z';
  private nextId = 1;

  create(): { id: number } {
    const id = this.nextId++;
    const conversation = { id, title: null, lastMessageAt: this.now };
    this.conversations.push({ ...conversation, messages: [] });
    return { id };
  }

  summaries(): ConversationSummary[] {
    return [...this.conversations]
      .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt))
      .map(({ id, title, lastMessageAt }) => ({ id, title, lastMessageAt }));
  }

  find(id: number): ConversationDetail {
    const found = this.conversations.find((item) => item.id === id);
    if (!found) throw new ApiError(404, `Conversa ${id} não encontrada`);
    return found;
  }

  remove(id: number): void {
    this.find(id);
    this.conversations = this.conversations.filter((item) => item.id !== id);
  }
}

/**
 * Trata as rotas `/assistant/*` como o backend (conversa que não existe = 404).
 *
 * @example fakeAssistantRoute(data, 'GET', '/assistant/status')
 */
export function fakeAssistantRoute(
  data: FakeAssistantData,
  method: HttpMethod,
  path: string,
): unknown {
  const key = `${method} ${path}`;
  if (key === 'GET /assistant/status') return data.status;
  if (key === 'GET /assistant/conversations') return data.summaries();
  if (key === 'POST /assistant/conversations') return data.create();
  const id = Number(CONVERSATION_ROUTE.exec(path)?.[1]);
  if (method === 'GET' && id) return data.find(id);
  if (method === 'DELETE' && id) return data.remove(id);
  throw new Error(`fakeAssistantRoute: rota não simulada ${key}`);
}

/**
 * Evento do assistente no formato que o stream entrega (tipo + JSON).
 *
 * @example sseOf({ type: 'delta', text: 'Oi' }) // { type: 'delta', data: '{"text":"Oi"}' }
 */
export function sseOf(event: AssistantStreamEvent): SseEvent {
  const { type, ...data } = event;
  return { type, data: JSON.stringify(data) };
}

/** Stream da pergunta com roteiro: guarda o que foi perguntado e toca os eventos, ou recusa antes. */
export class FakeAssistantStream {
  readonly asked: { path: string; body: unknown }[] = [];
  /** Eventos tocados na próxima pergunta. */
  script: AssistantStreamEvent[] = [];
  /** Recusa antes do stream (ex.: 429 da cota); nula = responde. */
  rejection: ApiError | null = null;
  /** Para antes do evento deste índice até `release()`, para ver a resposta chegando. */
  pauseBefore: number | null = null;
  private resume: (() => void) | null = null;

  release(): void {
    this.resume?.();
  }

  readonly opener: EventStreamOpener = async (path, onEvent, signal, body) => {
    this.asked.push({ path, body });
    if (this.rejection) throw this.rejection;
    for (const [index, event] of this.script.entries()) {
      if (index === this.pauseBefore) await this.paused();
      if (signal.aborted) return;
      onEvent(sseOf(event));
    }
  };

  private paused(): Promise<void> {
    return new Promise((resolve) => {
      this.resume = resolve;
    });
  }
}
