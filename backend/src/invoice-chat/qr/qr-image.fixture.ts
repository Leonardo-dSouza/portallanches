import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import jpeg from 'jpeg-js';
import { prepareZXingModule, writeBarcode } from 'zxing-wasm/writer';

// Fotos de mentira com QR Codes gerados no teste: nenhuma foto real entra no repositório.

const PIXELS_PER_MODULE = 6;
const MARGIN = 40;

async function prepareWriter(): Promise<void> {
  const wasm = import.meta.resolve('zxing-wasm/writer/zxing_writer.wasm');
  const { buffer } = new Uint8Array(await readFile(fileURLToPath(wasm)));
  await prepareZXingModule({
    overrides: { wasmBinary: buffer },
    fireImmediately: true,
  });
}

interface QrSymbol {
  data: Uint8ClampedArray | Uint8Array;
  width: number;
  height: number;
}

async function symbolOf(text: string): Promise<QrSymbol> {
  const { symbol } = await writeBarcode(text, { format: 'QRCode' });
  return symbol;
}

/** Desenha o símbolo com `PIXELS_PER_MODULE` por módulo a partir de `left`. */
function drawSymbol(
  canvas: { data: Uint8Array; width: number },
  symbol: QrSymbol,
  left: number,
): void {
  const side = symbol.width * PIXELS_PER_MODULE;
  for (let pixel = 0; pixel < side * side; pixel += 1) {
    const x = pixel % side;
    const y = Math.floor(pixel / side);
    const module =
      Math.floor(y / PIXELS_PER_MODULE) * symbol.width +
      Math.floor(x / PIXELS_PER_MODULE);
    const at = ((y + MARGIN) * canvas.width + x + left) * 4;
    canvas.data.fill(symbol.data[module], at, at + 3);
  }
}

/**
 * JPEG com um QR Code por texto, lado a lado, na ordem dada.
 *
 * @example await qrPhoto(['https://loja.example', 'https://…/qrcode?p=3526…'])
 */
export async function qrPhoto(texts: string[]): Promise<Uint8Array> {
  await prepareWriter();
  const symbols = await Promise.all(texts.map(symbolOf));
  const sides = symbols.map((s) => s.width * PIXELS_PER_MODULE + MARGIN);
  const width = sides.reduce((sum, side) => sum + side, MARGIN);
  const height = Math.max(...sides) + MARGIN;
  const canvas = { data: new Uint8Array(width * height * 4).fill(255), width };
  let left = MARGIN;
  for (const [index, symbol] of symbols.entries()) {
    drawSymbol(canvas, symbol, left);
    left += sides[index];
  }
  return jpeg.encode({ ...canvas, height }, 90).data;
}

/** Só o cabeçalho de um JPEG com as medidas dadas: serve para a recusa antes de abrir. */
export function jpegHeader(width: number, height: number): Uint8Array {
  const { data } = jpeg.encode(
    { data: new Uint8Array(8 * 8 * 4), width: 8, height: 8 },
    50,
  );
  const bytes = Uint8Array.from(data);
  const frame = bytes.findIndex((b, i) => b === 0xff && bytes[i + 1] === 0xc0);
  new DataView(bytes.buffer).setUint16(frame + 5, height);
  new DataView(bytes.buffer).setUint16(frame + 7, width);
  return bytes;
}
