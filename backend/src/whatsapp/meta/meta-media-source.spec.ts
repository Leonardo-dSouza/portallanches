import { MediaFailure } from '../media-source.js';
import { WHATSAPP_TEST_SETTINGS } from '../whatsapp-fakes.fixture.js';
import type { WhatsappSettings } from '../whatsapp-settings.js';
import {
  MetaMediaSource,
  type MediaFetch,
  type MediaFetchInit,
} from './meta-media-source.js';

const FILE_URL =
  'https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=1';
const PHOTO = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
const MB = 1024 * 1024;

type Reply = { status: number; chunks: Uint8Array[] } | { error: Error };

const json = (value: unknown): Reply => ({
  status: 200,
  chunks: [new TextEncoder().encode(JSON.stringify(value))],
});
const info = (fields: Record<string, unknown> = {}): Reply =>
  json({ url: FILE_URL, mime_type: 'image/jpeg', file_size: 4, ...fields });
const file = (...chunks: Uint8Array[]): Reply => ({ status: 200, chunks });

/** Meta de mentira: responde na ordem e conta os pedaços que foram lidos. */
class FakeMediaHttp {
  readonly calls: { url: string; init: MediaFetchInit }[] = [];
  chunksRead = 0;

  constructor(private readonly replies: Reply[]) {}

  readonly fetch: MediaFetch = async (url, init) => {
    this.calls.push({ url, init });
    const reply = this.replies.shift();
    if (!reply) throw new Error('pedido não combinado no teste');
    if ('error' in reply) throw reply.error;
    const { status, chunks } = reply;
    return { ok: status < 300, status, body: this.read(chunks) };
  };

  private async *read(chunks: Uint8Array[]) {
    for (const chunk of chunks) {
      this.chunksRead += 1;
      yield chunk;
    }
  }
}

function setup(
  replies: Reply[],
  settings: WhatsappSettings | null = WHATSAPP_TEST_SETTINGS,
) {
  const http = new FakeMediaHttp(replies);
  return { http, media: new MetaMediaSource(settings, http.fetch) };
}

async function failureOf(...replies: Reply[]) {
  const { http, media } = setup(replies);
  const failure: unknown = await media
    .download('100300')
    .catch((error: unknown) => error);
  if (failure instanceof MediaFailure) return { http, failure };
  throw new Error(`esperado MediaFailure, veio ${String(failure)}`);
}

describe('MetaMediaSource', () => {
  it('pede o endereço e baixa a foto, os dois com o token e sem redirecionar', async () => {
    const { http, media } = setup([
      info(),
      file(PHOTO.slice(0, 2), PHOTO.slice(2)),
    ]);

    expect(await media.download('100300')).toEqual(PHOTO);

    expect(http.calls.map(({ url }) => url)).toEqual([
      'https://graph.facebook.com/v25.0/100300',
      FILE_URL,
    ]);
    for (const { init } of http.calls) {
      expect(init).toMatchObject({
        method: 'GET',
        redirect: 'error',
        headers: { Authorization: 'Bearer segredo-x' },
      });
      expect(init.signal).toBeInstanceOf(AbortSignal);
    }
  });

  it.each([
    'http://lookaside.fbsbx.com/x',
    'https://lookaside.fbsbx.com.exemplo.com/x',
    'https://exemplo.com/lookaside.fbsbx.com',
    'https://lookaside.fbsbx.com@exemplo.com/x',
    'https://lookaside.fbsbx.com:8443/x',
    'nada',
  ])('outro endereço nunca recebe o token: %s', async (url) => {
    const { http, failure } = await failureOf(info({ url }), file(PHOTO));
    expect(http.calls).toHaveLength(1);
    expect(failure).toMatchObject({ cause: 'unavailable', code: 'bad_url' });
  });

  it('não é JPEG: nem baixa', async () => {
    const { http, failure } = await failureOf(info({ mime_type: 'image/png' }));
    expect(http.calls).toHaveLength(1);
    expect(failure.cause).toBe('unsupported');
  });

  it('tamanho anunciado acima de 5 MB: nem baixa', async () => {
    const { http, failure } = await failureOf(info({ file_size: 5 * MB + 1 }));
    expect(http.calls).toHaveLength(1);
    expect(failure.cause).toBe('tooLarge');
  });

  it('tamanho mentiroso: para de ler ao passar de 5 MB', async () => {
    const chunks = Array.from({ length: 10 }, () => new Uint8Array(MB));
    const { http, failure } = await failureOf(info(), file(...chunks));
    expect(failure.cause).toBe('tooLarge');
    // 1 pedaço das informações e 6 da foto.
    expect(http.chunksRead).toBe(7);
  });

  it.each<[string, Reply[], string]>([
    ['404 no id', [{ status: 404, chunks: [] }], 'http_404'],
    ['404 na foto', [info(), { status: 404, chunks: [] }], 'http_404'],
    ['resposta fora do formato', [json({ x: 1 })], 'bad_info'],
    ['resposta que não é JSON', [file(PHOTO)], 'bad_info'],
    [
      'tempo esgotado',
      [{ error: new DOMException('segredo-x', 'TimeoutError') }],
      'TimeoutError',
    ],
  ])('%s: indisponível, só com o código', async (_case, replies, code) => {
    const { failure } = await failureOf(...replies);
    expect(failure).toMatchObject({ cause: 'unavailable', code });
    expect(failure.message).not.toContain('segredo-x');
    expect(failure.message).not.toContain('100300');
  });

  it('desligado: não chama a Meta', async () => {
    const { http, media } = setup([], null);
    await expect(media.download('100300')).rejects.toMatchObject({
      code: 'disabled',
    });
    expect(http.calls).toEqual([]);
  });
});
