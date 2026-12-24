/** Consulta pública da NFC-e de SP: host fixo, só o `p` validado entra. */
export const SEFAZ_SP_QUERY_URL =
  'https://www.nfce.fazenda.sp.gov.br/NFCeConsultaPublica/Paginas/ConsultaQRCode.aspx';

/**
 * Link da nota para a pessoa abrir no celular. A barra vai codificada: crua, o WhatsApp corta o link nela.
 *
 * @example nfceQueryLink('3526…') // 'https://…/ConsultaQRCode.aspx?p=3526…%7C3%7C1'
 */
export const nfceQueryLink = (accessKey: string): string =>
  `${SEFAZ_SP_QUERY_URL}?p=${encodeURIComponent(`${accessKey}|3|1`)}`;
