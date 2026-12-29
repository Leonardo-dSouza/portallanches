import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { normalizeSearch } from '../assistant/domain/item-search.js';
import {
  MANUAL_EXPENSE_ENTRY,
  type ManualExpenseEntry,
} from '../expenses/expenses.api.js';
import type { DraftLine, ExpenseDetails } from './domain/expense-draft.js';
import { ONLY_EXPENSE } from './domain/expense-questions.js';
import {
  notUnderstood,
  readFreeAnswer,
  type FreeAnswer,
} from './domain/free-answer.js';
import type { Missing } from './domain/missing.js';
import { missingOf } from './domain/missing.js';
import { withStart } from './domain/new-expense.js';
import { nightOfDay } from './domain/spoken-day.js';
import { readMoney, withAmounts, withPlace } from './domain/typed-answer.js';
import { yesOrNo } from './domain/yes-no.js';
import { DraftLinesService } from './draft-lines.service.js';

/** O rascunho depois de uma resposta, com o que avisar antes da próxima mensagem. */
export type Change = { details: ExpenseDetails; problems: string[] };

const ONLY_EXPENSE_TEXT = /^(?:outros?(?:[\s,].*)?|s[oó] o gasto)$/iu;
const NO_PLACE =
  /^(?:pular|sem lugar|nenhum(?: lugar)?|n[aã]o (?:sei|lembro) o lugar)$/iu;
const UNKNOWN = /^n[aã]o (?:sei|lembro)$/iu;
/** Sem "no" antes, só vira lugar o que parece um; o resto pode ser qualquer coisa. */
const LOOKS_LIKE_PLACE =
  /^(?:super|hiper|mini)?(?:mercad|padaria|atacad|a[cç]ougue|posto|loja|dep[oó]sito|feira|distribuidora|hortifruti|farm[aá]cia|adega|sacol[aã]o|mercearia|quitanda)/iu;

/** Guarda numa vez tudo o que a resposta livre disse; o que não der para entender vira aviso. */
@Injectable()
export class FillAnswerService {
  constructor(
    @Inject(MANUAL_EXPENSE_ENTRY) private readonly entry: ManualExpenseEntry,
    @Inject(DraftLinesService) private readonly lines: DraftLinesService,
  ) {}

  /**
   * @example await fill.apply(details, missing, '69 reais, de 2L e no Mercado Exemplo', '2026-12-30') // valor, item e lugar
   */
  async apply(
    details: ExpenseDetails,
    missing: Missing,
    text: string,
    tonight: string,
  ): Promise<Change> {
    if (missing.fields.includes('start'))
      return { details: withStart(details, text, tonight), problems: [] };
    // Só falta o lugar: o texto todo é ele, mesmo com número ou "e" no nome.
    if (missing.fields.join() === 'place') return onlyPlace(details, text);
    const answer = readFreeAnswer(text, missing.fields);
    const steps = [
      (change: Change) => withFacts(change, answer, tonight),
      (change: Change) => this.withQuantity(change, answer.quantity, missing),
      (change: Change) => this.withSizes(change, answer.sizes, missing),
      (change: Change) => this.withTypeNumber(change, answer.typeNumber),
      (change: Change) => this.withWords(change, answer.words, missing),
    ];
    let change: Change = { details, problems: answer.problems };
    for (const step of steps) change = await step(change);
    return change;
  }

  private async withQuantity(
    change: Change,
    quantity: string | null,
    { line, fields }: Missing,
  ): Promise<Change> {
    if (quantity === null) return change;
    const isMany = change.details.lines.length > 1;
    // "foram 12" com vários itens não diz de qual.
    if (isMany && !fields.includes('quantity'))
      return withProblem(change, notUnderstood(quantity));
    try {
      const details = await this.lines.withQuantity(
        change.details,
        line,
        quantity,
      );
      return { ...change, details };
    } catch (error) {
      if (!(error instanceof BadRequestException)) throw error;
      return withProblem(change, error.message);
    }
  }

  /** "2L" completa o item; em quem é vendido por peso, "2 kg" é a quantidade. */
  private async withSizes(
    change: Change,
    sizes: string[],
    missing: Missing,
  ): Promise<Change> {
    let next = change;
    for (const size of sizes) next = await this.withSize(next, size, missing);
    return next;
  }

  private async withSize(
    change: Change,
    size: string,
    missing: Missing,
  ): Promise<Change> {
    const { line } = missing;
    const isOpen = !change.details.lines[line].settled;
    const narrowed = isOpen && (await this.lines.narrow(change, line, size));
    if (narrowed) return narrowed;
    if (missing.fields.includes('quantity'))
      return this.withQuantity(change, size, missing);
    return withProblem(
      change,
      isOpen ? `Não achei de ${size} no estoque.` : notUnderstood(size),
    );
  }

  private async withTypeNumber(
    change: Change,
    typed: string | null,
  ): Promise<Change> {
    if (typed === null) return change;
    const types = await this.entry.activeTypes();
    const type = types.at(Number(typed) - 1);
    if (type && Number(typed) > 0) return withType(change, type.id);
    return withProblem(
      change,
      `Não achei o tipo "${typed}": esperado um da lista, de 1 a ${types.length}.`,
    );
  }

  private async withWords(
    change: Change,
    words: string[],
    missing: Missing,
  ): Promise<Change> {
    let next = change;
    for (const word of words) next = await this.withWord(next, word, missing);
    return next;
  }

  private async withWord(
    change: Change,
    word: string,
    { line }: Missing,
  ): Promise<Change> {
    const { details } = change;
    if (skipsPlace(details, word)) return withoutPlace(change);
    if (repeatsItem(details.lines[line], word)) return change;
    const types = await this.entry.activeTypes();
    const type = types.find(({ name }) => sameText(name, word));
    if (type) return withType(change, type.id);
    if (!details.lines[line].settled) {
      const narrowed = await this.itemOf(change, line, word);
      if (narrowed) return narrowed;
    }
    return isPlace(details, word)
      ? { ...change, details: withPlace(details, word) }
      : withProblem(change, notUnderstood(word));
  }

  private async itemOf(
    change: Change,
    line: number,
    word: string,
  ): Promise<Change | null> {
    if (!ONLY_EXPENSE_TEXT.test(word))
      return this.lines.narrow(change, line, word);
    const { details } = await this.lines.choose(
      change.details,
      line,
      ONLY_EXPENSE,
    );
    return { ...change, details };
  }
}

const withProblem = (change: Change, problem: string): Change => ({
  ...change,
  problems: [...change.problems, problem],
});

const withType = (change: Change, expenseTypeId: number): Change => ({
  ...change,
  details: { ...change.details, expenseTypeId },
});

const withoutPlace = (change: Change): Change => ({
  ...change,
  details: { ...change.details, placeSettled: true },
});

const sameText = (a: string, b: string): boolean =>
  a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }) === 0;

/** "coca 2L" depois de "comprei 6 cocas": o nome já estava dito. */
function repeatsItem({ name, supply }: DraftLine, word: string): boolean {
  const known = normalizeSearch(`${name} ${supply?.name ?? ''}`).split(' ');
  return normalizeSearch(word)
    .split(' ')
    .every((part) => known.includes(part));
}

function onlyPlace(details: ExpenseDetails, text: string): Change {
  const isOther = yesOrNo(text) === 'yes' || readMoney(text) !== null;
  return isOther
    ? { details, problems: [notUnderstood(text)] }
    : { details: withPlace(details, text), problems: [] };
}

/** Fora o lugar, só pode faltar o tipo, que tem lista própria. */
const isPlaceLeft = (details: ExpenseDetails): boolean =>
  !details.placeSettled &&
  (missingOf(details, true)?.fields ?? []).every((field) => field === 'type');

/** Palavras sem "no" antes são o lugar se mais nada estiver em dúvida, ou se parecerem um. */
const isPlace = (details: ExpenseDetails, word: string): boolean =>
  !details.placeSettled &&
  !yesOrNo(word) &&
  !UNKNOWN.test(word) &&
  (isPlaceLeft(details) || LOOKS_LIKE_PLACE.test(word));

/** "não sei" só é o lugar quando ele é a dúvida que resta. */
const skipsPlace = (details: ExpenseDetails, word: string): boolean =>
  !details.placeSettled &&
  (NO_PLACE.test(word) || (UNKNOWN.test(word) && isPlaceLeft(details)));

/** O que não depende do cadastro: noite, desconto, lugar com "no" e valor. */
function withFacts(
  change: Change,
  { day, discount, place, amounts, isPaid }: FreeAnswer,
  tonight: string,
): Change {
  const { details } = change;
  const said: ExpenseDetails = {
    ...details,
    businessDate: day ? nightOfDay(day, tonight) : details.businessDate,
    discount: discount ?? details.discount,
    place: place ?? details.place,
    placeSettled: details.placeSettled || place !== null,
    amountIs: isPaid && amounts.length > 0 ? 'paid' : details.amountIs,
  };
  const problem = problemOf(amounts, details);
  if (problem) return withProblem({ ...change, details: said }, problem);
  const isSaid = amounts.length > 0;
  return { ...change, details: isSaid ? withAmounts(said, amounts) : said };
}

function problemOf(
  amounts: string[],
  { lines }: ExpenseDetails,
): string | null {
  if (amounts.includes('0.00')) return 'O valor precisa ser maior que zero.';
  if (amounts.length < 2 || amounts.length === lines.length) return null;
  return lines.length === 1
    ? 'Vi mais de um valor. Qual foi o total?'
    : `Recebi ${amounts.length} valores para ${lines.length} itens.`;
}
