export const QR_READER = Symbol('QR_READER');

/** Lê a chave da NFC-e na foto do cupom. A foto fica só na memória. */
export interface QrReader {
  /** Nulo: sem QR Code de nota legível, foto quebrada ou tempo esgotado. */
  readKey(jpeg: Uint8Array): Promise<string | null>;
}
