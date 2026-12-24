import { WorkerQrReader } from './worker-qr-reader.js';

const KEY = '35261011222333000181650010000012341123456780';
const JPEG = new Uint8Array([1, 2, 3]);

/** Worker de verdade com o código dado: só o conteúdo do arquivo é trocado. */
const workerRunning = (code: string): URL =>
  new URL(`data:text/javascript,${encodeURIComponent(code)}`);

const replying = (value: string): string =>
  `import { parentPort, workerData } from 'node:worker_threads';
   parentPort.postMessage(${value});`;

describe('WorkerQrReader', () => {
  it('devolve a chave que o worker leu da foto', async () => {
    const code = replying(`workerData.length === 3 ? '${KEY}' : null`);
    const reader = new WorkerQrReader(workerRunning(code));
    expect(await reader.readKey(JPEG)).toBe(KEY);
  });

  it('foto sem chave: nulo', async () => {
    const reader = new WorkerQrReader(workerRunning(replying('null')));
    expect(await reader.readKey(JPEG)).toBeNull();
  });

  it('worker que quebra: nulo', async () => {
    const reader = new WorkerQrReader(workerRunning('throw new Error("x")'));
    expect(await reader.readKey(JPEG)).toBeNull();
  });

  it('worker que sai sem responder: nulo', async () => {
    const reader = new WorkerQrReader(workerRunning('process.exit(0)'));
    expect(await reader.readKey(JPEG)).toBeNull();
  });

  it('worker que não responde é encerrado no tempo-limite e devolve nulo', async () => {
    const beats = new Int32Array(new SharedArrayBuffer(4));
    const code = `import { workerData } from 'node:worker_threads';
      for (;;) Atomics.add(workerData, 0, 1);`;
    const reader = new WorkerQrReader(workerRunning(code), 300);
    expect(await reader.readKey(beats as unknown as Uint8Array)).toBeNull();
    const stoppedAt = Atomics.load(beats, 0);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(stoppedAt).toBeGreaterThan(0);
    expect(Atomics.load(beats, 0)).toBe(stoppedAt);
  });

  it('lê uma foto por vez, para a memória não somar', async () => {
    const running = new Int32Array(new SharedArrayBuffer(4));
    const code = `import { parentPort, workerData } from 'node:worker_threads';
      const others = Atomics.add(workerData, 0, 1);
      setTimeout(() => { Atomics.sub(workerData, 0, 1); parentPort.postMessage(String(others)); }, 50);`;
    const reader = new WorkerQrReader(workerRunning(code));
    const shared = running as unknown as Uint8Array;
    const seen = await Promise.all([1, 2, 3].map(() => reader.readKey(shared)));
    expect(seen).toEqual(['0', '0', '0']);
  });
});
