import { BadRequestException } from '@nestjs/common';
import { QUESTION } from '../../common/question-words.js';
import { TYPED_MONEY, typedMoney } from '../../common/typed-money.js';
import type { AskedField, ExpenseDetails } from './expense-draft.js';
import { AMOUNT_TEXT, DISCOUNT_TEXT } from './expense-questions.js';
import { sumOf } from './item-list.js';
import { nightOfDay, takeDay } from './spoken-day.js';

const MONEY = new RegExp(
  `^(?:r\\$\\s*)?(${TYPED_MONEY})(?:\\s*rea(?:is|l))?$`,
  'i',
);
const PLACE_DISCOUNT = new RegExp(
  `^(.*?)[\\s,;]*(?:com\\s+)?desconto\\s+(?:de\\s+)?(?:r\\$\\s*)?(${TYPED_MONEY})(?:\\s*reais)?$`,
  'i',
);
const NO_PLACE = /^(?:0|n[aã]o|nenhum|pular|sem lugar|n[aã]o sei)?$/i;
const PREPOSITION = /^(?:foi\s+)?(?:n[ao]s?|em)\s+/i;
const PLACE_MAX = 60;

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

/** "35", "R$ 35,90" ou "35 reais" com 2 casas; nulo se não for só um valor. */
export function readMoney(text: string): string | null {
  const match = MONEY.exec(text.trim());
  return match && typedMoney(match[1]);
}

function moneyOr(text: string, example: string): string {
  const money = readMoney(text);
  if (money) return money;
  throw new BadRequestException(
    `Não entendi "${text.slice(0, 40)}". ${example}`,
  );
}

const noZero = (money: string): string | null =>
  money === '0.00' ? null : money;

/** "60, 56, 27", "60 56 27" ou "60,56,27"; com dois itens, "60,56" é um valor só. */
export function moneyList(text: string): string[] {
  const numbers = text.replace(/r\$\s*/gi, '');
  const spaced = numbers.split(/\s*(?:;|,\s)\s*|\s+e\s+|\s+(?=\d)/i);
  const parts = spaced.length === 1 ? numbers.split(',') : spaced;
  const list = parts.map(readMoney);
  return list.every((money) => money !== null) ? list : [];
}

/** Um valor é o total; vários, um para cada item. Lança 400 se a conta não bater. */
export function withAmounts(
  details: ExpenseDetails,
  amounts: readonly string[],
): ExpenseDetails {
  const { lines } = details;
  if (amounts.length === 1) {
    const cleared = lines.map((line) => ({ ...line, amount: null }));
    return withAmount({ ...details, lines: cleared }, amounts[0]);
  }
  if (amounts.length !== lines.length)
    throw new BadRequestException(
      `Recebi ${amounts.length} valores para ${lines.length} itens.`,
    );
  const priced = lines.map((line, index) => ({
    ...line,
    amount: amounts[index],
  }));
  return withAmount({ ...details, lines: priced }, sumOf(amounts));
}

function amountsIn(text: string, { lines }: ExpenseDetails): string[] {
  const list =
    lines.length > 1 && readMoney(text) === null ? moneyList(text) : [];
  return list.length > 1 ? list : [moneyOr(text, AMOUNT_TEXT)];
}

/** "desconto 5" como resposta de "De onde foi? Se teve desconto…" responde as duas coisas. */
const withDiscount = (
  details: ExpenseDetails,
  discount: string | null,
): ExpenseDetails => ({
  ...details,
  discount,
  placeSettled: details.placeSettled || details.asked?.field === 'place',
});

/** Quem corrige o valor vê no resumo o cheio, antes do desconto; quem só responde segue o que tinha escrito. */
const withAmount = (
  details: ExpenseDetails,
  amount: string,
): ExpenseDetails => ({
  ...details,
  amount,
  amountIs: details.amount === null ? details.amountIs : 'full',
});

/** O lugar escrito, com ou sem "no" antes e com desconto junto; "não" e "pular" ficam sem lugar. */
export function withPlace(
  details: ExpenseDetails,
  text: string,
): ExpenseDetails {
  const match = PLACE_DISCOUNT.exec(text);
  const named = (match ? match[1] : text).trim().replace(PREPOSITION, '');
  const place = NO_PLACE.test(named) ? null : named.slice(0, PLACE_MAX).trim();
  const discount = match ? noZero(typedMoney(match[2])) : details.discount;
  // "desconto 5" sozinho não apaga o lugar que já estava escolhido.
  const kept = match && named === '' ? details.place : place;
  return { ...details, place: kept, discount, placeSettled: true };
}

function withDate(
  details: ExpenseDetails,
  text: string,
  tonight: string,
): ExpenseDetails {
  const typed = /^\d/.test(text) ? `dia ${text}` : text;
  const { rest, day } = takeDay(typed);
  if (day && rest.trim() === '')
    return { ...details, businessDate: nightOfDay(day, tonight) };
  throw new BadRequestException('Esse dia não existe. Exemplo: dia 29/12');
}

/**
 * O lançamento com a resposta escrita. Lança 400 com o exemplo certo se ela não servir. Item, quantidade e tipo
 * dependem do cadastro e ficam com o serviço.
 *
 * @example withAnswer(details, 'amount', '35,90', '2026-12-30').amount // '35.90'
 */
export function withAnswer(
  details: ExpenseDetails,
  field: Exclude<AskedField, 'item' | 'quantity' | 'type'>,
  text: string,
  today: string,
): ExpenseDetails {
  const answer = text.trim();
  switch (field) {
    case 'amount':
      return withAmounts(details, amountsIn(answer, details));
    case 'discount':
      return withDiscount(details, noZero(moneyOr(answer, DISCOUNT_TEXT)));
    case 'place':
      return withPlace(details, answer);
    case 'date':
      return withDate(details, answer, today);
  }
}

/** O que a pessoa escreve sobre o lançamento aberto, sem usar os botões. */
export type TypedEdit =
  | { kind: 'confirm' | 'cancel' | 'fix' }
  | { kind: 'set'; field: AskedField; line: number; text: string };

const WHOLE_WORDS: Readonly<Record<string, 'confirm' | 'cancel' | 'fix'>> = {
  confirmar: 'confirm',
  cancelar: 'cancel',
  corrigir: 'fix',
};
interface EditEntry {
  field: AskedField;
  pattern: RegExp;
  example: string;
  meaning: string;
}

/**
 * O que dá para escrever sobre o resumo aberto; a ajuda sai desta mesma lista. O formato é estreito de propósito:
 * "desconto 2 5,00" é da nota, e "valor do estoque" é pergunta.
 */
export const EDITS: readonly EditEntry[] = [
  {
    field: 'amount',
    pattern: /^valor\s+((?:r\$\s*)?[\d.,]+)$/i,
    example: 'valor 38,50',
    meaning: 'muda o valor',
  },
  {
    field: 'discount',
    pattern: /^desconto\s+((?:r\$\s*)?[\d.,]+)$/i,
    example: 'desconto 5',
    meaning: 'desconto de R$ 5,00; desconto 0 tira',
  },
  {
    field: 'place',
    pattern: /^lugar\s+(.+)$/i,
    example: 'lugar Mercado Exemplo',
    meaning: 'muda o lugar',
  },
  {
    field: 'quantity',
    pattern: /^quantidade\s+(\d.*)$/i,
    example: 'quantidade 2 caixas',
    meaning: 'muda quanto entrou no estoque',
  },
  {
    field: 'type',
    pattern: /^tipo(?:\s+(\d{1,3}))?$/i,
    example: 'tipo',
    meaning: 'mostra os tipos de gasto; tipo 2 escolhe',
  },
  {
    field: 'date',
    pattern: /^(dia\s+\d{1,2}\/\d{1,2})$/i,
    example: 'dia 29/12',
    meaning: 'lança na noite de 29/12',
  },
];

/**
 * @example parseEdit('desconto 5') // { kind: 'set', field: 'discount', line: 0, text: '5' }
 */
export function parseEdit(text: string): TypedEdit | null {
  const typed = text.trim();
  if (!isAnswer(typed)) return null;
  const kind = WHOLE_WORDS[typed.toLowerCase()];
  if (kind) return { kind };
  for (const { pattern, field } of EDITS) {
    const match = pattern.exec(typed);
    if (match) return { kind: 'set', field, line: 0, text: match[1] ?? '' };
  }
  return null;
}
