import { FakeSseResponse } from './fake-sse-response.fixture.js';
import { SseWriter } from './sse-writer.js';

describe('SseWriter', () => {
  it('abre com os cabeçalhos de stream e manda event + data JSON numa linha', () => {
    const response = new FakeSseResponse();
    const writer = new SseWriter(response);

    writer.open();
    writer.send({ type: 'delta', text: 'linha 1\nlinha 2' });
    writer.send({ type: 'done', messageId: 7, sources: [], unverified: [] });

    expect(response.headers['Content-Type']).toBe(
      'text/event-stream; charset=utf-8',
    );
    expect(response.headers['X-Accel-Buffering']).toBe('no');
    expect(response.flushed).toBe(true);
    expect(response.chunks).toEqual([
      'event: delta\ndata: {"text":"linha 1\\nlinha 2"}\n\n',
      'event: done\ndata: {"messageId":7,"sources":[],"unverified":[]}\n\n',
    ]);
  });

  it('depois de fechado não escreve mais nada', () => {
    const response = new FakeSseResponse();
    const writer = new SseWriter(response);

    writer.close();
    writer.send({ type: 'delta', text: 'tarde demais' });
    writer.close();

    expect(response.chunks).toEqual([]);
  });
});
