import type { AnswerChannel } from './ask-assistant.service.js';
import { streamAnswer } from './answer-stream.js';
import { FakeSseResponse } from './runtime/fake-sse-response.fixture.js';

describe('streamAnswer', () => {
  it('abre o SSE, escreve o que a resposta emite e fecha no fim', async () => {
    const response = new FakeSseResponse();

    await streamAnswer(response, async ({ emit }) => {
      emit({ type: 'delta', text: 'Oi' });
      emit({ type: 'done', messageId: 4, sources: [], unverified: [] });
    });

    expect(response.headers['Content-Type']).toContain('text/event-stream');
    expect(response.chunks).toEqual([
      'event: delta\ndata: {"text":"Oi"}\n\n',
      'event: done\ndata: {"messageId":4,"sources":[],"unverified":[]}\n\n',
    ]);
    expect(response.writableEnded).toBe(true);
  });

  it('a aba fechou: o sinal aborta e o resto não é escrito', async () => {
    const response = new FakeSseResponse();
    let channel: AnswerChannel | undefined;

    await streamAnswer(response, async (opened) => {
      channel = opened;
      response.disconnect();
      opened.emit({ type: 'delta', text: 'depois' });
    });

    expect(channel?.signal.aborted).toBe(true);
    expect(response.chunks).toEqual([]);
    expect(response.writableEnded).toBe(true);
  });

  it('fecha a resposta mesmo quando a resposta lança', async () => {
    const response = new FakeSseResponse();
    const failing = () => Promise.reject(new Error('inesperado'));

    await expect(streamAnswer(response, failing)).rejects.toThrow('inesperado');

    expect(response.writableEnded).toBe(true);
  });
});
