import { pixelCountOf } from './jpeg-size.js';
import { jpegHeader } from './qr-image.fixture.js';

describe('pixelCountOf', () => {
  it('lê as medidas do cabeçalho, sem abrir a imagem', () => {
    expect(pixelCountOf(jpegHeader(5000, 4000))).toBe(20_000_000);
  });

  it('lê também de um pedaço de um buffer maior, como o do download', () => {
    const jpeg = jpegHeader(300, 200);
    const padded = new Uint8Array(jpeg.length + 7);
    padded.set(jpeg, 7);
    expect(pixelCountOf(padded.subarray(7))).toBe(60_000);
  });

  it.each([
    ['vazio', new Uint8Array()],
    ['PNG', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a])],
    ['JPEG cortado antes das medidas', jpegHeader(300, 200).slice(0, 40)],
  ])('%s: nulo', (_case, bytes) => {
    expect(pixelCountOf(bytes)).toBeNull();
  });
});
