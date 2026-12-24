import {
  Inject,
  Injectable,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  INVOICE_EXPENSE_ENTRY,
  type InvoiceExpenseEntry,
} from '../expenses/expenses.api.js';
import type { NfceInvoice } from '../nfce/nfce-invoice.js';
import {
  looksLikePastedInvoice,
  readPastedInvoice,
} from '../nfce/nfce-pasted-text.js';
import { nfceQueryLink } from '../nfce/nfce-query-url.js';
import { PatientNfceReader } from '../nfce/patient-nfce-reader.js';
import { typedInvoiceKey } from './domain/typed-invoice-key.js';
import { QR_READER, type QrReader } from './qr/qr-reader.js';

const UNREADABLE_PHOTO =
  'Não consegui ler o QR Code. Mande uma foto mais de perto, só do QR Code, ou o link que a câmera do celular abre.';

const pasteInstead = (accessKey: string): string =>
  `A SEFAZ não respondeu. Dá para lançar assim mesmo:\n${nfceQueryLink(accessKey)}\n\nAbra, selecione tudo, copie e cole aqui.`;

/** Da foto, do link, da chave ou do texto colado até a nota lida. O que impede vira erro 4xx com o texto para a pessoa. */
@Injectable()
export class InvoiceIntakeService {
  constructor(
    @Inject(QR_READER) private readonly qr: QrReader,
    @Inject(PatientNfceReader) private readonly sefaz: PatientNfceReader,
    @Inject(INVOICE_EXPENSE_ENTRY) private readonly entry: InvoiceExpenseEntry,
  ) {}

  /**
   * @example await intake.fromPhoto(jpeg, onWaiting) // a nota, ou 422 pedindo outra foto
   */
  async fromPhoto(
    jpeg: Uint8Array,
    onWaiting: () => Promise<void>,
  ): Promise<NfceInvoice> {
    const accessKey = await this.qr.readKey(jpeg);
    if (accessKey) return this.fromKey(accessKey, onWaiting);
    throw new UnprocessableEntityException(UNREADABLE_PHOTO);
  }

  /**
   * Nulo: o texto não é nota.
   *
   * @example await intake.fromText('quanto vendi hoje?', onWaiting) // null
   */
  async fromText(
    text: string,
    onWaiting: () => Promise<void>,
  ): Promise<NfceInvoice | null> {
    if (looksLikePastedInvoice(text)) {
      const invoice = readPastedInvoice(text);
      await this.entry.assertUnused(invoice.accessKey);
      return invoice;
    }
    const accessKey = typedInvoiceKey(text);
    return accessKey ? this.fromKey(accessKey, onWaiting) : null;
  }

  /** A repetida é barrada antes de consultar a SEFAZ. */
  private async fromKey(
    accessKey: string,
    onWaiting: () => Promise<void>,
  ): Promise<NfceInvoice> {
    await this.entry.assertUnused(accessKey);
    try {
      return await this.sefaz.read(accessKey, onWaiting);
    } catch (error) {
      if (!(error instanceof ServiceUnavailableException)) throw error;
      throw new UnprocessableEntityException(pasteInstead(accessKey));
    }
  }
}
