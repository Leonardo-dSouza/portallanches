import { setTimeout } from 'node:timers/promises';
import { Module } from '@nestjs/common';
import { CLOCK } from '../common/clock.js';
import {
  HttpNfcePageSource,
  NFCE_FETCH,
  NFCE_LOG,
  type NfceFetch,
  type NfceLog,
} from './http-nfce-page-source.js';
import { NFCE_PAGE_SOURCE } from './nfce-page-source.js';
import { NfceReaderService } from './nfce-reader.service.js';
import { NFCE_WAIT, PatientNfceReader } from './patient-nfce-reader.js';

const nodeFetch: NfceFetch = (url, init) => fetch(url, init);
const jsonLog: NfceLog = (entry) => console.warn(JSON.stringify(entry));

/** Leitura da NFC-e na consulta pública da SEFAZ-SP. */
@Module({
  providers: [
    NfceReaderService,
    PatientNfceReader,
    { provide: NFCE_PAGE_SOURCE, useClass: HttpNfcePageSource },
    { provide: NFCE_FETCH, useValue: nodeFetch },
    { provide: NFCE_LOG, useValue: jsonLog },
    { provide: NFCE_WAIT, useValue: (ms: number) => setTimeout(ms) },
    { provide: CLOCK, useValue: () => new Date() },
  ],
  exports: [NfceReaderService, PatientNfceReader],
})
export class NfceModule {}
