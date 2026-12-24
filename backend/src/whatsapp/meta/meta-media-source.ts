import { Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { MediaFailure, type MediaSource } from '../media-source.js';
import { errorName } from '../whatsapp-log.js';
import {
  WHATSAPP_SETTINGS,
  type WhatsappSettings,
} from '../whatsapp-settings.js';
import { GRAPH_URL } from './graph-url.js';

export type MediaFetchInit = {
  method: 'GET';
  headers: Record<string, string>;
  /** O token não pode seguir um redirecionamento. */
  redirect: 'error';
  signal: AbortSignal;
};

/** O pedaço da resposta do `fetch` que o download usa. */
export type MediaResponse = {
  ok: boolean;
  status: number;
  body: AsyncIterable<Uint8Array> | null;
};

export type MediaFetch = (
  url: string,
  init: MediaFetchInit,
) => Promise<MediaResponse>;

export const MEDIA_FETCH = Symbol('MEDIA_FETCH');

const MEDIA_HOST = 'lookaside.fbsbx.com';
const TIMEOUT_MS = 10_000;
/** Limite da Meta para imagem. */
const MAX_BYTES = 5 * 1024 * 1024;

const infoSchema = z.object({
  url: z.string(),
  mime_type: z.string(),
  // A documentação mostra texto e os exemplos, número.
  file_size: z.coerce.number().optional(),
});
type MediaInfo = z.infer<typeof infoSchema>;

const unavailable = (code: string): MediaFailure =>
  new MediaFailure('unavailable', code);

/** Lê contando: o tamanho anunciado pode não ser o verdadeiro. */
async function readUpToLimit(
  body: AsyncIterable<Uint8Array>,
): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of body) {
    size += chunk.length;
    if (size > MAX_BYTES) throw new MediaFailure('tooLarge', 'too_large');
    chunks.push(chunk);
  }
  return new Uint8Array(Buffer.concat(chunks));
}

function parsedInfo(bytes: Uint8Array): MediaInfo {
  try {
    return infoSchema.parse(JSON.parse(Buffer.from(bytes).toString('utf8')));
  } catch {
    // O erro do JSON ou do zod repetiria o endereço da foto.
    throw unavailable('bad_info');
  }
}

/** Só o host de mídia da Meta recebe o token. */
function mediaUrlOf({ url, mime_type, file_size }: MediaInfo): string {
  const parsed = URL.canParse(url) ? new URL(url) : null;
  if (parsed?.origin !== `https://${MEDIA_HOST}`) throw unavailable('bad_url');
  const mimeType = mime_type.split(';')[0].trim().toLowerCase();
  if (mimeType !== 'image/jpeg')
    throw new MediaFailure('unsupported', 'not_jpeg');
  if (file_size !== undefined && file_size > MAX_BYTES)
    throw new MediaFailure('tooLarge', 'too_large');
  return parsed.href;
}

/** Foto pela API da Meta: o id vira um endereço, e o endereço vale por 5 minutos. */
@Injectable()
export class MetaMediaSource implements MediaSource {
  constructor(
    @Inject(WHATSAPP_SETTINGS)
    private readonly settings: WhatsappSettings | null,
    @Inject(MEDIA_FETCH) private readonly fetchMedia: MediaFetch,
  ) {}

  /**
   * @example await media.download('1003383421387256') // os bytes do JPEG, até 5 MB
   */
  async download(imageId: string): Promise<Uint8Array> {
    const infoUrl = `${GRAPH_URL}/${encodeURIComponent(imageId)}`;
    const info = parsedInfo(await this.get(infoUrl));
    return this.get(mediaUrlOf(info));
  }

  private async get(url: string): Promise<Uint8Array> {
    if (!this.settings) throw unavailable('disabled');
    const { accessToken } = this.settings;
    try {
      const { ok, status, body } = await this.fetchMedia(url, {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` },
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!ok || !body) throw unavailable(`http_${status}`);
      return await readUpToLimit(body);
    } catch (error) {
      if (error instanceof MediaFailure) throw error;
      throw unavailable(errorName(error));
    }
  }
}
