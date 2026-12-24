export const MEDIA_SOURCE = Symbol('MEDIA_SOURCE');

/** Foto recebida, sem o resto do módulo saber que vem da Meta. Lança `MediaFailure`. */
export interface MediaSource {
  /** Os bytes do JPEG, só em memória. */
  download(imageId: string): Promise<Uint8Array>;
}

/**
 * Foto que não veio. Só leva o código: nunca o id da mídia, o endereço ou o token.
 *
 * @example throw new MediaFailure('unavailable', 'http_404')
 */
export class MediaFailure extends Error {
  override readonly name = 'MediaFailure';

  constructor(
    override readonly cause: 'unsupported' | 'tooLarge' | 'unavailable',
    readonly code: string,
  ) {
    super(`foto do WhatsApp não veio: ${cause} (${code})`);
  }
}
