import type { AnswerChannel } from './ask-assistant.service.js';
import { SseWriter, type SseResponse } from './runtime/sse-writer.js';

/** O pedaço da resposta do Express que a rota usa: o do `SseWriter` mais o aviso de conexão fechada. */
export interface StreamResponse extends SseResponse {
  on(event: 'close', listener: () => void): unknown;
}

/**
 * Abre o SSE, entrega à resposta um canal (emitir + sinal) e fecha no fim. O sinal aborta quando a conexão
 * fecha: o `close` da resposta, porque o do pedido dispara assim que o corpo do POST é lido (Node ≥ 16).
 * Com a conexão fechada nada mais é escrito (o socket já foi destruído). Depois de a resposta acabar, o
 * aborto não tem mais o que cancelar.
 *
 * @example await streamAnswer(response, (channel) => asker.answer(prepared, channel));
 */
export async function streamAnswer(
  response: StreamResponse,
  answer: (channel: AnswerChannel) => Promise<void>,
): Promise<void> {
  const writer = new SseWriter(response);
  const client = new AbortController();
  response.on('close', () => client.abort());
  writer.open();
  try {
    await answer({
      signal: client.signal,
      emit: (event) => {
        if (!client.signal.aborted) writer.send(event);
      },
    });
  } finally {
    writer.close();
  }
}
