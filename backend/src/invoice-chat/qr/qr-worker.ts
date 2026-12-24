import { parentPort, workerData } from 'node:worker_threads';
import { readInvoiceKey } from './read-invoice-key.js';

// Roda fora da thread da API: tratar a foto leva segundos e travaria o caixa (ver worker-qr-reader.ts).
parentPort?.postMessage(await readInvoiceKey(workerData as Uint8Array));
