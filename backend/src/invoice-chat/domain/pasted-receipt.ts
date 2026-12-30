import { QUESTION } from '../../common/question-words.js';

// O texto da página da SEFAZ é lido pelo nfce-pasted-text.ts. Aqui é o cupom de papel copiado da foto, que muda de
// loja para loja e não traz como conferir a nota: só dá para reconhecer (uso real de 2026-12-30).

const TOTAL = /(?<!\p{L})total(?!\p{L})[^\n\d]{0,20}\d[\d.]*,\d{2}(?!\d)/iu;
const HEADER = /c[oó]d(?:igo|\.)?\s*[/|-]?\s*descri[cç][aã]o|(?<!\p{L})cnpj/iu;
/** O cupom alinha o valor com muitos espaços: "TOTAL FINAL    R$                 35,90". */
const WIDE_GAP = /[^\S\n]+/g;
const MONEY_AT_END = /\d,\d{2}\s*$/;
const MIN_LINES = 3;

/**
 * O texto parece um cupom de papel colado? Quem usa responde sem o assistente: ele não grava nota, e o texto pode ter
 * dado do consumidor.
 *
 * @example looksLikePastedReceipt('CODIGO/DESCRICAO\n001 QUEIJO 35,90\nTOTAL R$ 35,90') // true
 */
export function looksLikePastedReceipt(text: string): boolean {
  const tight = text.replace(WIDE_GAP, ' ');
  const lines = tight.split('\n').filter((line) => line.trim() !== '');
  if (lines.length < MIN_LINES || !TOTAL.test(tight)) return false;
  if (HEADER.test(tight)) return true;
  const priced = lines.filter((line) => MONEY_AT_END.test(line));
  return priced.length >= MIN_LINES && !QUESTION.test(text);
}
