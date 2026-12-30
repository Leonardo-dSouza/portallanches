import { QUESTION } from '../../common/question-words.js';
import { COMMANDS } from './command-glossary.js';
import { openingsOf, type CommandOpening } from './command-opening.js';
import { parseInvoiceCommand, type InvoiceCommand } from './invoice-command.js';
import { looksLikePastedReceipt } from './pasted-receipt.js';

/** Uma linha da mensagem; sem comando quando não deu para entender. */
export interface TypedLine {
  text: string;
  command: InvoiceCommand | null;
}

/** O que a mensagem escrita quer da nota em conversa. */
export type InvoiceMessage =
  | { kind: 'command'; command: InvoiceCommand }
  | { kind: 'lines'; lines: TypedLine[] }
  /** Parece correção, mas fora do formato. */
  | { kind: 'unclear' }
  /** Cupom de papel colado em texto. */
  | { kind: 'receipt' };

const ITEM_NUMBER = /(?<!\p{L})ite(?:m|ns)\s+\d/iu;
/** "desconto dia 22/12" e "desconto de dezembro de 2026" falam de um período: é consulta. */
const PERIOD =
  /\d\/\d|(?<!\p{L})(?:hoje|ontem|dias?|noites?|semanas?|m[eê]s|meses|anos?|janeiro|fevereiro|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)(?!\p{L})/iu;

/** Um comando de item seguido de algo que lembra o item. "com estoque abaixo de 10" é consulta, "com estoque 2 x" não. */
function isAboutItem({ entry, rest, isExact }: CommandOpening): boolean {
  if (rest === '') return !isExact;
  if (!entry.aboutItems) return false;
  if (/(?<!\p{L})ite(?:m|ns)(?!\p{L})/u.test(rest)) return true;
  return entry.word.endsWith('estoque') ? /^\d/.test(rest) : /\d/.test(rest);
}

const looksLikeCorrection = (text: string): boolean =>
  !QUESTION.test(text) &&
  !PERIOD.test(text) &&
  (ITEM_NUMBER.test(text) || openingsOf(text).some(isAboutItem));

function readLines(texts: string[]): InvoiceMessage | null {
  const lines = texts.map((text) => ({
    text,
    command: parseInvoiceCommand(text),
  }));
  const isOurs = lines.some(
    ({ text, command }) => command !== null || looksLikeCorrection(text),
  );
  return isOurs ? { kind: 'lines', lines } : null;
}

/**
 * Lê a mensagem inteira: um comando, vários (um por linha), uma correção fora do formato ou um cupom colado. Nulo
 * quando é pergunta ao assistente.
 *
 * @example readInvoiceMessage('desconto 11 1,60\nfora 4')?.kind // 'lines'
 */
export function readInvoiceMessage(text: string): InvoiceMessage | null {
  if (looksLikePastedReceipt(text)) return { kind: 'receipt' };
  const texts = text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
  const command = parseInvoiceCommand(text);
  const isWhole = texts.length === 1 || command?.kind !== 'incomplete';
  if (command && isWhole) return { kind: 'command', command };
  if (texts.length > 1) return readLines(texts);
  return looksLikeCorrection(text) ? { kind: 'unclear' } : null;
}

/** Para quem não começou com comando nenhum: os dois mais usados. */
const USUAL_WORDS = ['fora', 'desconto'];

/**
 * O formato certo do comando que a pessoa tentou, ou dos mais usados se não dá para saber.
 *
 * @example formatFor('fora cebola') // 'fora 4 (o item 4 não é da lanchonete)'
 */
export function formatFor(text: string): string {
  // "itens 4 e 5 fora" não queria a lista de itens.
  const opened = openingsOf(text)
    .filter(({ entry, rest }) => entry.word !== 'itens' || rest === '')
    .map(({ entry }) => entry);
  const usual = COMMANDS.filter(({ word }) => USUAL_WORDS.includes(word));
  return (opened.length > 0 ? opened : usual)
    .map(({ example, lines: [first] }) =>
      first?.example === example ? `${example} (${first.meaning})` : example,
    )
    .join(' ou ');
}
