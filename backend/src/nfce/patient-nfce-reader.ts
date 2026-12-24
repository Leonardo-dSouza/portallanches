import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { CLOCK, type Clock } from '../common/clock.js';
import type { NfceInvoice } from './nfce-invoice.js';
import { NfceReaderService } from './nfce-reader.service.js';

export const NFCE_WAIT = Symbol('NFCE_WAIT');

/** Espera entre as tentativas, trocável no teste. */
export type NfceWait = (ms: number) => Promise<unknown>;

const MAX_ATTEMPTS = 4;
const RETRY_AFTER_MS = 5000;
const DEADLINE_MS = 30_000;

/**
 * Lê a nota com novas tentativas: a SEFAZ derruba parte das consultas do servidor (5 de 12 em
 * 2026-12-23), e a mesma consulta passa pouco depois. Só o 503 repete; o resto responde na hora.
 */
@Injectable()
export class PatientNfceReader {
  constructor(
    @Inject(NfceReaderService) private readonly reader: NfceReaderService,
    @Inject(NFCE_WAIT) private readonly wait: NfceWait,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /**
   * Até 4 consultas, 5 s entre elas, sem começar outra passados 30 s. `onWaiting` roda uma vez,
   * na primeira falha, para avisar que está demorando.
   *
   * @example await patient.read('3526…', () => replies.sendNotice(target, 'Lendo a nota…'))
   */
  async read(
    accessKey: string,
    onWaiting: () => Promise<void>,
  ): Promise<NfceInvoice> {
    const startedAt = this.clock().getTime();
    for (let attempt = 1; ; attempt += 1) {
      const invoice = await this.attempt(accessKey, attempt, startedAt);
      if (invoice) return invoice;
      const notice = attempt === 1 ? quietly(onWaiting) : undefined;
      await Promise.all([this.wait(RETRY_AFTER_MS), notice]);
    }
  }

  /** Nulo = caiu, e ainda cabe outra tentativa. */
  private async attempt(
    accessKey: string,
    attempt: number,
    startedAt: number,
  ): Promise<NfceInvoice | null> {
    try {
      return await this.reader.read(accessKey);
    } catch (error) {
      if (this.mayRetry(error, attempt, startedAt)) return null;
      throw error;
    }
  }

  private mayRetry(
    error: unknown,
    attempt: number,
    startedAt: number,
  ): boolean {
    if (!(error instanceof ServiceUnavailableException)) return false;
    if (attempt >= MAX_ATTEMPTS) return false;
    const nextStartsAt = this.clock().getTime() + RETRY_AFTER_MS;
    return nextStartsAt - startedAt < DEADLINE_MS;
  }
}

/** O aviso é cortesia: se não sair, a leitura continua. */
async function quietly(notify: () => Promise<void>): Promise<void> {
  try {
    await notify();
  } catch {
    // Quem envia já registra a própria falha no log.
  }
}
