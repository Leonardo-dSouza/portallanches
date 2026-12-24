// Versões tratadas da foto do cupom. A lista e a ordem saíram do teste com 5 fotos reais em
// 2026-12-23: escala, desfoque leve (tira o ruído do papel térmico) e contraste local (sombra).

/** Foto em tons de cinza (0 a 255), linha a linha. Em 8 bits: com float a memória passava do teto. */
export interface GrayPhoto {
  pixels: Uint8ClampedArray;
  width: number;
  height: number;
}

interface Treatment {
  longSide: number;
  blur: number;
  level: boolean;
}

const TREATMENTS: readonly Treatment[] = [
  { longSide: 1280, blur: 0, level: false },
  { longSide: 1280, blur: 1, level: false },
  { longSide: 1600, blur: 1, level: false },
  { longSide: 1600, blur: 2, level: true },
  { longSide: 960, blur: 1, level: true },
  { longSide: 1920, blur: 2, level: true },
];
/** Tom do fundo depois do contraste local. */
const PAPER_TONE = 160;
/** O fundo é a média numa janela de 1/60 do lado maior para cada lado. */
const BACKGROUND_FRACTION = 60;

/**
 * As versões tratadas da foto, uma de cada vez: quem lê para na primeira que servir.
 *
 * @example for (const variant of photoVariants(photo)) await decode(variant);
 */
export function* photoVariants(photo: GrayPhoto): Generator<GrayPhoto> {
  for (const { longSide, blur, level } of TREATMENTS) {
    const blurred = boxBlur(scaleTo(photo, longSide), blur);
    yield level
      ? levelBackground(blurred, Math.round(longSide / BACKGROUND_FRACTION))
      : blurred;
  }
}

function scaleTo(photo: GrayPhoto, longSide: number): GrayPhoto {
  const factor = longSide / Math.max(photo.width, photo.height);
  if (factor === 1) return photo;
  // Ao reduzir, a média dos vizinhos evita serrilhar os módulos do QR Code.
  const source = boxBlur(photo, factor < 1 ? Math.floor(0.5 / factor) : 0);
  const width = Math.round(photo.width * factor);
  const height = Math.round(photo.height * factor);
  const pixels = new Uint8ClampedArray(width * height);
  for (let index = 0; index < pixels.length; index += 1) {
    const x = ((index % width) + 0.5) / factor - 0.5;
    const y = (Math.floor(index / width) + 0.5) / factor - 0.5;
    pixels[index] = toneAt(source, x, y);
  }
  return { pixels, width, height };
}

/** Tom entre os quatro pixels vizinhos (interpolação bilinear). */
function toneAt(photo: GrayPhoto, x: number, y: number): number {
  const { pixels, width, height } = photo;
  const left = Math.max(0, Math.min(width - 2, Math.floor(x)));
  const top = Math.max(0, Math.min(height - 2, Math.floor(y)));
  const dx = Math.max(0, Math.min(1, x - left));
  const dy = Math.max(0, Math.min(1, y - top));
  const at = top * width + left;
  const upper = pixels[at] * (1 - dx) + pixels[at + 1] * dx;
  const lower = pixels[at + width] * (1 - dx) + pixels[at + width + 1] * dx;
  return upper * (1 - dy) + lower * dy;
}

/** Média da janela de `radius` para cada lado: na horizontal e depois na vertical. */
function boxBlur(photo: GrayPhoto, radius: number): GrayPhoto {
  if (radius < 1) return photo;
  const { width, height } = photo;
  const rows = new Uint8ClampedArray(width * height);
  for (let y = 0; y < height; y += 1)
    blurLine(
      photo.pixels,
      rows,
      { start: y * width, step: 1, length: width },
      radius,
    );
  const pixels = new Uint8ClampedArray(width * height);
  for (let x = 0; x < width; x += 1)
    blurLine(rows, pixels, { start: x, step: width, length: height }, radius);
  return { pixels, width, height };
}

/** Uma linha ou coluna da foto: onde começa, de quanto em quanto anda e quantos pixels tem. */
interface PixelLine {
  start: number;
  step: number;
  length: number;
}

function blurLine(
  from: Uint8ClampedArray,
  to: Uint8ClampedArray,
  { start, step, length }: PixelLine,
  radius: number,
): void {
  let sum = 0;
  let count = 0;
  for (let ahead = 0; ahead < length + radius; ahead += 1) {
    if (ahead < length) {
      sum += from[start + ahead * step];
      count += 1;
    }
    const behind = ahead - 2 * radius - 1;
    if (behind >= 0) {
      sum -= from[start + behind * step];
      count -= 1;
    }
    const center = ahead - radius;
    if (center >= 0) to[start + center * step] = sum / count;
  }
}

/** Divide pelo fundo em volta: sombra e papel amassado ficam no mesmo tom. */
function levelBackground(photo: GrayPhoto, radius: number): GrayPhoto {
  const background = boxBlur(photo, radius).pixels;
  const pixels = photo.pixels.map((tone, index) =>
    Math.min(255, (PAPER_TONE * tone) / Math.max(1, background[index])),
  );
  return { ...photo, pixels };
}
