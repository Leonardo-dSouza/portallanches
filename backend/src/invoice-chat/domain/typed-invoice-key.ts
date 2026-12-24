import { parseNfceCode } from '../../nfce/nfce-access-key.js';

const KEY_IN_LINK = /[?&]p=(\d{44})(?!\d)/;
const SEFAZ_LINK = /\bfazenda\.sp\.gov\.br\b/i;
/** Mensagem só de números, comprida demais para ser telefone ou opção do menu. */
const LONG_NUMBER = /^[\d\s]{30,}$/;

/**
 * Chave da nota mandada em texto: o link que a câmera abre ou os 44 números. Do link sai só a chave,
 * porque o da contingência traz outros campos. Nulo se o texto não for nota; 400 se a chave estiver errada.
 *
 * @example typedInvoiceKey('https://…/qrcode?p=3526…|3|1') // '3526…'
 */
export function typedInvoiceKey(text: string): string | null {
  const inLink = KEY_IN_LINK.exec(text)?.[1];
  if (inLink) return parseNfceCode(inLink).accessKey;
  const trimmed = text.trim();
  if (!LONG_NUMBER.test(trimmed) && !SEFAZ_LINK.test(trimmed)) return null;
  return parseNfceCode(trimmed).accessKey;
}
