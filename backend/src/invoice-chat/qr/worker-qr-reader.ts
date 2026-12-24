import { Worker } from 'node:worker_threads';
import type { QrReader } from './qr-reader.js';

const QR_WORKER = new URL('./qr-worker.js', import.meta.url);
const TIMEOUT_MS = 10_000;

/** Lê o QR Code num worker por foto, encerrado no fim, em erro ou em 10 s. */
export class WorkerQrReader implements QrReader {
  /** Uma foto por vez: três juntas somariam a memória no contêiner de 512 MB. */
  private previous: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly workerFile: URL = QR_WORKER,
    private readonly timeoutMs: number = TIMEOUT_MS,
  ) {}

  /**
   * @example await reader.readKey(jpeg) // '3526…', ou null se não leu
   */
  readKey(jpeg: Uint8Array): Promise<string | null> {
    const reading = this.previous.then(() => this.readInWorker(jpeg));
    this.previous = reading;
    return reading;
  }

  private async readInWorker(jpeg: Uint8Array): Promise<string | null> {
    const worker = new Worker(this.workerFile, { workerData: jpeg });
    const key = await this.answerOf(worker);
    await worker.terminate();
    return key;
  }

  private answerOf(worker: Worker): Promise<string | null> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(null), this.timeoutMs);
      const finish = (key: string | null): void => {
        clearTimeout(timer);
        resolve(key);
      };
      worker.once('message', finish);
      worker.once('error', () => finish(null));
      worker.once('exit', () => finish(null));
    });
  }
}
