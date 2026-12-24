import {
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { NfcePageSource } from './nfce-page-source.js';
import { nfceErrorPageHtml, nfcePageHtml } from './nfce-page.fixture.js';
import { SAMPLE_PAGE } from './nfce-page.fixture.js';
import { NfceReaderService } from './nfce-reader.service.js';
import { PatientNfceReader } from './patient-nfce-reader.js';

const KEY = '35261011222333000181650010000012341123456780';
const GOOD_PAGE = nfcePageHtml(SAMPLE_PAGE);

/** SEFAZ instável: cada consulta gasta `attemptMs` no relógio e devolve a próxima resposta da fila. */
class FlakySefaz implements NfcePageSource {
  readonly queries: string[] = [];
  readonly waits: number[] = [];
  private nowMs = 0;

  constructor(
    private readonly replies: (string | 'down')[],
    private readonly attemptMs = 0,
  ) {}

  async fetchPage(queryParam: string): Promise<string> {
    this.queries.push(queryParam);
    this.nowMs += this.attemptMs;
    const reply = this.replies.shift() ?? 'down';
    if (reply === 'down') throw new ServiceUnavailableException('SEFAZ fora');
    return reply;
  }

  readonly wait = async (ms: number): Promise<void> => {
    this.waits.push(ms);
    this.nowMs += ms;
  };

  readonly clock = (): Date => new Date(this.nowMs);
}

const readerOf = (sefaz: FlakySefaz) =>
  new PatientNfceReader(new NfceReaderService(sefaz), sefaz.wait, sefaz.clock);

/** Aviso "lendo a nota" contado; pode falhar como um envio que não saiu. */
class WaitingNotice {
  calls = 0;
  constructor(private readonly error: Error | null = null) {}
  readonly send = async (): Promise<void> => {
    this.calls += 1;
    if (this.error) throw this.error;
  };
}

describe('PatientNfceReader', () => {
  it('três quedas e depois a nota: devolve a nota com 3 esperas de 5 s', async () => {
    const sefaz = new FlakySefaz(['down', 'down', 'down', GOOD_PAGE]);
    const notice = new WaitingNotice();
    const invoice = await readerOf(sefaz).read(KEY, notice.send);
    expect(invoice.accessKey).toBe(KEY);
    expect(sefaz.waits).toEqual([5000, 5000, 5000]);
    expect(notice.calls).toBe(1);
  });

  it('consulta sempre pela chave com "|3|1", também na nota de contingência', async () => {
    const sefaz = new FlakySefaz([GOOD_PAGE]);
    await readerOf(sefaz).read(KEY, new WaitingNotice().send);
    expect(sefaz.queries).toEqual([`${KEY}|3|1`]);
  });

  it('nota lida de primeira não avisa nem espera', async () => {
    const sefaz = new FlakySefaz([GOOD_PAGE]);
    const notice = new WaitingNotice();
    await readerOf(sefaz).read(KEY, notice.send);
    expect(notice.calls).toBe(0);
    expect(sefaz.waits).toEqual([]);
  });

  it('quatro quedas lançam o 503, sem quinta consulta', async () => {
    const sefaz = new FlakySefaz([]);
    await expect(
      readerOf(sefaz).read(KEY, new WaitingNotice().send),
    ).rejects.toThrow(ServiceUnavailableException);
    expect(sefaz.queries).toHaveLength(4);
  });

  it.each([
    ['cancelada', nfcePageHtml({ ...SAMPLE_PAGE, status: 'canceled' })],
    ['não achada', nfceErrorPageHtml('Nota não encontrada')],
  ])('nota %s responde na hora', async (_case, page) => {
    const sefaz = new FlakySefaz([page, GOOD_PAGE]);
    await expect(
      readerOf(sefaz).read(KEY, new WaitingNotice().send),
    ).rejects.toThrow(UnprocessableEntityException);
    expect(sefaz.queries).toHaveLength(1);
  });

  it('erro ao avisar não interrompe a leitura', async () => {
    const sefaz = new FlakySefaz(['down', GOOD_PAGE]);
    const notice = new WaitingNotice(new Error('envio falhou'));
    await expect(readerOf(sefaz).read(KEY, notice.send)).resolves.toMatchObject(
      { accessKey: KEY },
    );
  });

  it('passados 30 s, não começa outra tentativa', async () => {
    // 10 s por consulta: 10, espera, 25, e a terceira só começaria aos 30.
    const sefaz = new FlakySefaz(['down', 'down', GOOD_PAGE], 10_000);
    await expect(
      readerOf(sefaz).read(KEY, new WaitingNotice().send),
    ).rejects.toThrow(ServiceUnavailableException);
    expect(sefaz.queries).toHaveLength(2);
  });
});
