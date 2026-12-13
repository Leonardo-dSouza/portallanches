import type { SseResponse } from './sse-writer.js';

/**
 * Resposta do Express de mentira: guarda cabeçalhos e pedaços escritos e avisa `close` como a de verdade
 * (no fim da resposta ou quando a aba cai, por `disconnect`).
 */
export class FakeSseResponse implements SseResponse {
  readonly headers: Record<string, string> = {};
  readonly chunks: string[] = [];
  flushed = false;
  writableEnded = false;
  private readonly closeListeners: (() => void)[] = [];

  setHeader(name: string, value: string): this {
    this.headers[name] = value;
    return this;
  }

  flushHeaders(): void {
    this.flushed = true;
  }

  write(chunk: string): boolean {
    this.chunks.push(chunk);
    return true;
  }

  end(): this {
    this.writableEnded = true;
    this.closeListeners.forEach((listener) => listener());
    return this;
  }

  on(event: 'close', listener: () => void): this {
    this.closeListeners.push(listener);
    return this;
  }

  /** A aba fechou antes do fim. */
  disconnect(): void {
    this.closeListeners.forEach((listener) => listener());
  }
}
