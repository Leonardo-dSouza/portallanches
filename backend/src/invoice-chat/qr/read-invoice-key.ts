import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import jpeg from 'jpeg-js';
import {
  prepareZXingModule,
  readBarcodes,
  type ReaderOptions,
} from 'zxing-wasm/reader';
import { parseNfceCode } from '../../nfce/nfce-access-key.js';
import { pixelCountOf } from './jpeg-size.js';
import { photoVariants, type GrayPhoto } from './photo-variants.js';

const MEGAPIXEL = 1_000_000;
const MAX_PIXELS = 16 * MEGAPIXEL;
// Abrir o JPEG para tratar gasta ~40 bytes por pixel (medido em 2026-12-23): 8 megapixels chegavam ao
// teto de 512 MB do contêiner e derrubariam a API. A foto comum do WhatsApp tem de 2 a 3.
const MAX_TREATED_PIXELS = 4 * MEGAPIXEL;
const READER_OPTIONS: ReaderOptions = {
  formats: ['QRCode'],
  binarizer: 'LocalAverage',
  tryHarder: true,
  tryInvert: false,
  tryRotate: false,
  // O cupom de contingência traz também um QR Code de propaganda.
  maxNumberOfSymbols: 5,
};
// Do QR Code sai só a chave: na contingência vêm depois campos fora do formato, até do consumidor.
const KEY_IN_CODE = /(?:[?&]p=|^)(\d{44})(?!\d)/;

/**
 * Procura a chave da NFC-e nos QR Codes da foto: na original e depois nas versões tratadas, parando na
 * primeira válida. Nulo se nenhuma servir, se a foto não abrir ou se passar de 16 megapixels (pelo
 * cabeçalho, antes de abrir). É cálculo pesado: roda no `qr-worker`.
 *
 * @example await readInvoiceKey(jpeg) // '3526…'
 */
export async function readInvoiceKey(
  photo: Uint8Array,
): Promise<string | null> {
  const pixels = pixelCountOf(photo);
  if (pixels === null || pixels > MAX_PIXELS) return null;
  await loadReader();
  // A original vai direto ao leitor, que a abre com muito menos memória que o jpeg-js.
  const key = await keyIn(photo);
  if (key || pixels > MAX_TREATED_PIXELS) return key;
  return keyInTreated(photo);
}

async function keyInTreated(photo: Uint8Array): Promise<string | null> {
  const gray = tryOpen(photo);
  if (!gray) return null;
  for (const variant of photoVariants(gray)) {
    const key = await keyIn(toImageData(variant));
    if (key) return key;
  }
  return null;
}

function openPhoto(photo: Uint8Array): GrayPhoto {
  const { data, width, height } = jpeg.decode(photo, { useTArray: true });
  const pixels = new Uint8ClampedArray(width * height);
  for (let index = 0; index < pixels.length; index += 1) {
    const at = index * 4;
    pixels[index] = 0.3 * data[at] + 0.59 * data[at + 1] + 0.11 * data[at + 2];
  }
  return { pixels, width, height };
}

function tryOpen(photo: Uint8Array): GrayPhoto | null {
  try {
    return openPhoto(photo);
  } catch {
    return null;
  }
}

/** O `.wasm` vem do pacote instalado: sem isto a biblioteca baixaria de um CDN. */
async function loadReader(): Promise<void> {
  const wasm = import.meta.resolve('zxing-wasm/reader/zxing_reader.wasm');
  const { buffer } = new Uint8Array(await readFile(fileURLToPath(wasm)));
  await prepareZXingModule({
    overrides: { wasmBinary: buffer },
    fireImmediately: true,
  });
}

async function keyIn(image: Uint8Array | ImageData): Promise<string | null> {
  const codes = await readBarcodes(image, READER_OPTIONS);
  for (const code of codes) {
    const key = code.isValid ? keyInText(code.text) : null;
    if (key) return key;
  }
  return null;
}

function keyInText(text: string): string | null {
  const key = KEY_IN_CODE.exec(text)?.[1];
  if (!key) return null;
  try {
    return parseNfceCode(key).accessKey;
  } catch {
    return null;
  }
}

function toImageData({ pixels, width, height }: GrayPhoto): ImageData {
  const data = new Uint8ClampedArray(pixels.length * 4);
  pixels.forEach((tone, index) => {
    data.fill(tone, index * 4, index * 4 + 3);
    data[index * 4 + 3] = 255;
  });
  return { data, width, height, colorSpace: 'srgb' } as ImageData;
}
