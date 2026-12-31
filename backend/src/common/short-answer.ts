import { QUESTION } from './question-words.js';

/** Uma linha curta e que não é pergunta nem nota: é a resposta do que o bot perguntou. */
const ANSWER_MAX = 200;
const NOTE_TEXT = /https?:\/\/|(?:\d[\s.]*){44}/i;

/** "vendas de hoje", "lucro da semana": sem número e falando de um período, é consulta. Só "ontem" é resposta. */
const ABOUT_PERIOD =
  /^[^\d]*\p{L}[^\d]*\s(?:hoje|ontem|semana|m[eê]s)(?!\p{L})[^\d]*$/iu;

/**
 * Com o bot esperando resposta, o texto é ela? Cupom colado, link de nota e pergunta seguem o caminho de sempre.
 *
 * @example isAnswer('Padaria Exemplo, desconto 5') // true
 * @example isAnswer('quanto vendi hoje?') // false
 */
export const isAnswer = (text: string): boolean =>
  text.length <= ANSWER_MAX &&
  !text.includes('\n') &&
  !QUESTION.test(text) &&
  !ABOUT_PERIOD.test(text.trim()) &&
  !NOTE_TEXT.test(text) &&
  text.trim() !== '';
