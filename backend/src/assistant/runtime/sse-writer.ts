import type { AssistantStreamEvent } from '../contracts/stream-events.js';

/** O pedaço da resposta do Express que o stream usa (o fake das specs implementa só isto). */
export interface SseResponse {
  setHeader(name: string, value: string): unknown;
  flushHeaders(): void;
  write(chunk: string): boolean;
  end(): unknown;
  readonly writableEnded: boolean;
}

/**
 * Escreve os eventos do assistente como SSE (`event:` + `data:` JSON numa linha), no formato que o
 * `parseSseEvents` do front já lê. Depois de fechado, ignora o resto (a aba pode ter saído).
 *
 * @example writer.open(); writer.send({ type: 'delta', text: 'Oi' }); writer.close();
 */
export class SseWriter {
  constructor(private readonly response: SseResponse) {}

  open(): void {
    this.response.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    this.response.setHeader('Cache-Control', 'no-cache, no-transform');
    this.response.setHeader('Connection', 'keep-alive');
    // Proxy (nginx) não segura o stream esperando juntar.
    this.response.setHeader('X-Accel-Buffering', 'no');
    this.response.flushHeaders();
  }

  send(event: AssistantStreamEvent): void {
    if (this.response.writableEnded) return;
    const { type, ...data } = event;
    this.response.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
  }

  close(): void {
    if (!this.response.writableEnded) this.response.end();
  }
}
