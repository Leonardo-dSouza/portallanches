const MARKER = 0xff;
const START_OF_IMAGE = 0xffd8;
/** Quadro com as medidas: SOF0 a SOF15, menos as três marcas do meio que são tabelas. */
const isFrame = (code: number): boolean =>
  code >= 0xc0 && code <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(code);

/**
 * Pixels da imagem pelas medidas do cabeçalho JPEG, sem abrir: um arquivo pequeno pode virar uma
 * imagem que enche a memória. Nulo se não for um JPEG com medidas.
 *
 * @example pixelCountOf(jpeg) // 1920000 (1600 x 1200)
 */
export function pixelCountOf(jpeg: Uint8Array): number | null {
  const view = new DataView(jpeg.buffer, jpeg.byteOffset, jpeg.byteLength);
  if (view.byteLength < 4 || view.getUint16(0) !== START_OF_IMAGE) return null;
  let at = 2;
  while (at + 9 <= view.byteLength && view.getUint8(at) === MARKER) {
    if (isFrame(view.getUint8(at + 1)))
      return view.getUint16(at + 5) * view.getUint16(at + 7);
    at += 2 + view.getUint16(at + 2);
  }
  return null;
}
