// A nota é de SP: a emissão aparece no horário de Brasília, mesmo num navegador em outro fuso.
const ISSUED_AT = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'America/Sao_Paulo',
});

const SEFAZ_SP_QUERY_URL =
  'https://www.nfce.fazenda.sp.gov.br/NFCeConsultaPublica/Paginas/ConsultaQRCode.aspx';

/**
 * Data e hora da emissão da nota.
 *
 * @example formatIssuedAt('2026-10-18T20:14:11.000Z') // '18/10/2026 17:14'
 */
export function formatIssuedAt(issuedAt: string): string {
  return ISSUED_AT.format(new Date(issuedAt)).replace(', ', ' ');
}

/**
 * Dia e mês da emissão da nota no fuso de SP.
 *
 * @example formatDayMonth('2026-10-30T14:20:00.000Z') // '30/10'
 */
export function formatDayMonth(issuedAt: string): string {
  return formatIssuedAt(issuedAt).slice(0, 5);
}

/**
 * Quando a compra foi emitida: o cupom sem nota fiscal só tem o dia, então a hora não aparece.
 *
 * @example formatDocumentDate({ number: null, issuedAt: '2026-12-30T15:00:00.000Z' }) // '30/12/2026'
 */
export function formatDocumentDate(purchase: {
  number: number | null;
  issuedAt: string;
}): string {
  const issued = formatIssuedAt(purchase.issuedAt);
  return purchase.number === null ? issued.slice(0, 10) : issued;
}

/**
 * Como a compra se identifica: o número da nota ou, sem ela, que é um cupom.
 *
 * @example documentNumberLabel(null) // 'Cupom sem nota fiscal'
 */
export function documentNumberLabel(number: number | null): string {
  return number === null ? 'Cupom sem nota fiscal' : `nº ${number}`;
}

/**
 * CNPJ com a máscara de sempre; o que não tiver 14 números fica como veio.
 *
 * @example formatCnpj('06057223058250') // '06.057.223/0582-50'
 */
export function formatCnpj(cnpj: string): string {
  const parts = /^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/.exec(cnpj);
  if (!parts) return cnpj;
  const [, a, b, c, branch, digits] = parts;
  return `${a}.${b}.${c}/${branch}-${digits}`;
}

/**
 * Raiz do CNPJ (os 8 primeiros números, a empresa) com os pontos.
 *
 * @example formatCnpjRoot('06057223') // '06.057.223'
 */
export function formatCnpjRoot(root: string): string {
  return root.replace(/^(\d{2})(\d{3})(\d{3})$/, '$1.$2.$3');
}

/**
 * Página da nota na consulta pública da SEFAZ-SP, para conferir o original.
 *
 * @example sefazInvoiceUrl('3526…') // 'https://www.nfce.fazenda.sp.gov.br/…?p=3526…|3|1'
 */
export function sefazInvoiceUrl(accessKey: string): string {
  return `${SEFAZ_SP_QUERY_URL}?p=${accessKey}|3|1`;
}

/** @example itemCountLabel(20) // '20 itens' */
export function itemCountLabel(count: number): string {
  return `${count} ${count === 1 ? 'item' : 'itens'}`;
}

/**
 * Os itens da nota e, se houver, quantos ficaram fora da lanchonete (2026-10-25).
 *
 * @example invoiceItemsLabel(20, 3) // '20 itens · 3 fora'
 */
export function invoiceItemsLabel(count: number, outside: number): string {
  const items = itemCountLabel(count);
  return outside > 0 ? `${items} · ${outside} fora` : items;
}

/**
 * Diferença do preço pago sobre a base, com sinal e vírgula; sem base na data, "sem base".
 *
 * @example formatBaseDiff('2.2') // '+2,2%'
 */
export function formatBaseDiff(diffPercent: string | null): string {
  if (diffPercent === null) return 'sem base';
  const text = `${diffPercent.replace('.', ',')}%`;
  if (diffPercent.startsWith('-') || diffPercent === '0.0') return text;
  return `+${text}`;
}

/**
 * A diferença sobre a base em palavras (2026-12-02: "-27,6%" verde solto não dizia se pagou mais
 * ou menos). Sem base na data, "sem base".
 *
 * @example formatBaseDiffWords('-17.6') // '17,6% abaixo da base'
 */
export function formatBaseDiffWords(diffPercent: string | null): string {
  if (diffPercent === null) return 'sem base';
  if (Number(diffPercent) === 0) return 'igual à base';
  const size = `${diffPercent.replace('-', '').replace('.', ',')}%`;
  return diffPercent.startsWith('-')
    ? `${size} abaixo da base`
    : `${size} acima da base`;
}

/**
 * Cor da diferença sobre a base: vermelho acima, verde abaixo, neutro sem base na data.
 *
 * @example baseDiffTone({ diffPercent: '2.2', above: true }) // 'danger'
 */
export function baseDiffTone(price: {
  diffPercent: string | null;
  above: boolean;
}): 'danger' | 'success' | 'muted' {
  if (price.diffPercent === null) return 'muted';
  return price.above ? 'danger' : 'success';
}

/** Classes inteiras por tom (o Tailwind só gera classe que aparece inteira no código). */
export const BASE_DIFF_TEXT_CLASS = {
  danger: 'text-danger font-semibold',
  success: 'text-success font-semibold',
  muted: 'text-muted',
} as const;

/**
 * Formata o selo de lançamento no estoque: "No estoque · 14/11 · nome".
 *
 * @example formatStockEnteredBadge('2026-11-14T15:30:00.000Z', 'Leonardo') // 'No estoque · 14/11 · Leonardo'
 */
export function formatStockEnteredBadge(
  stockEnteredAt: string,
  stockEnteredByName: string | null | undefined,
): string {
  const dayMonth = formatDayMonth(stockEnteredAt);
  if (!stockEnteredByName) {
    return `No estoque · ${dayMonth}`;
  }
  return `No estoque · ${dayMonth} · ${stockEnteredByName}`;
}
