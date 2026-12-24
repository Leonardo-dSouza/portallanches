import { photoVariants, type GrayPhoto } from './photo-variants.js';

/** Foto de um tom só, com um ponto claro no meio. */
function photoWithDot(width: number, height: number): GrayPhoto {
  const pixels = new Uint8ClampedArray(width * height).fill(100);
  pixels[Math.floor(height / 2) * width + Math.floor(width / 2)] = 200;
  return { pixels, width, height };
}

describe('photoVariants', () => {
  const variants = [...photoVariants(photoWithDot(400, 200))];

  it('segue as escalas do plano, pelo lado maior', () => {
    expect(variants.map((v) => [v.width, v.height])).toEqual([
      [1280, 640],
      [1280, 640],
      [1600, 800],
      [1600, 800],
      [960, 480],
      [1920, 960],
    ]);
  });

  it('o desfoque espalha o ponto claro e mantém o resto', () => {
    const peak = (index: number) =>
      variants[index].pixels.reduce((a, b) => Math.max(a, b));
    expect(peak(1)).toBeLessThan(peak(0));
    expect(variants[1].pixels[0]).toBeCloseTo(100);
  });

  it('o contraste local leva o fundo ao mesmo tom, com sombra ou sem', () => {
    const shadow = photoWithDot(400, 200);
    shadow.pixels.forEach((tone, index) => {
      if (index % 400 < 200) shadow.pixels[index] = tone / 2;
    });
    const [, , , leveled] = photoVariants(shadow);
    expect(leveled.pixels[0]).toBeCloseTo(160);
    expect(leveled.pixels.at(-1)).toBeCloseTo(160);
  });

  it('foto deitada ou em pé escala pelo lado maior', () => {
    const [scaled] = photoVariants(photoWithDot(200, 400));
    expect([scaled.width, scaled.height]).toEqual([640, 1280]);
  });

  it('reduz foto grande', () => {
    const [scaled] = photoVariants(photoWithDot(2560, 1280));
    expect([scaled.width, scaled.height]).toEqual([1280, 640]);
    expect(scaled.pixels[0]).toBeCloseTo(100);
  });
});
