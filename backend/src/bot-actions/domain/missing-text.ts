import type { ControlledSupply } from '../../expenses/expenses.api.js';
import type { ExpenseDetails } from './expense-draft.js';
import { ROWS_PER_PAGE, START_TEXT, unitsOf } from './expense-questions.js';
import type { Missing, MissingField } from './missing.js';

const SIZE = /\d\s*(?:ml|l|litros?|kg|g)(?!\p{L})/iu;
const EACH_EXAMPLE = [60, 56, 27, 30, 12, 18, 45, 9, 24, 15];

/** O que o cadastro sabe do item em dúvida. */
export interface MissingContext {
  options: readonly Pick<ControlledSupply, 'name'>[];
  supply: ControlledSupply | null;
}

/** Só o tamanho separa os insumos: "qual tamanho" diz mais do que "qual deles". */
const differsInSize = (name: string, options: MissingContext['options']) =>
  !SIZE.test(name) && options.every((option) => SIZE.test(option.name));

function itemPart(
  { lines }: ExpenseDetails,
  line: number,
  options: MissingContext['options'],
): string {
  const { name } = lines[line];
  if (!differsInSize(name, options)) return `qual deles é "${name}"`;
  return lines.length === 1 ? 'qual tamanho' : `qual tamanho de "${name}"`;
}

function quantityPart(
  { lines }: ExpenseDetails,
  line: number,
  supply: ControlledSupply | null,
): string {
  const unit =
    supply && supply.countUnit !== 'un' ? ` ${supply.countUnit}` : '';
  const of = lines.length > 1 ? ` de ${supply?.name ?? lines[line].name}` : '';
  return `quantos${unit} vieram${of}`;
}

function partOf(
  field: MissingField,
  details: ExpenseDetails,
  line: number,
  { options, supply }: MissingContext,
): string {
  switch (field) {
    case 'start':
      return 'o que foi';
    case 'amount':
      return details.lines.length > 1 ? 'quanto foi no total' : 'quanto foi';
    case 'amounts':
      return 'quanto foi cada item (na ordem)';
    case 'item':
      return itemPart(details, line, options);
    case 'quantity':
      return quantityPart(details, line, supply);
    case 'place':
      return 'em qual lugar';
    case 'type':
      return 'qual é o tipo do gasto';
  }
}

/** Uma linha de ajuda, só quando a resposta tem um formato que a pessoa não adivinha. */
function hintsOf(
  { fields }: Missing,
  { lines }: ExpenseDetails,
  { options, supply }: MissingContext,
): string[] {
  const hints: string[] = [];
  if (fields.includes('amounts'))
    hints.push(`Exemplo: ${EACH_EXAMPLE.slice(0, lines.length).join(', ')}`);
  if (supply && fields.includes('quantity')) {
    const units = unitsOf(supply);
    if (units.length > 1)
      hints.push(`Pode ser em ${units.join(' ou ')}, como 2 ${units[0]}.`);
  }
  if (options.length > ROWS_PER_PAGE)
    hints.push('Se não estiver na lista, escreva mais do nome.');
  return hints;
}

const joined = (parts: string[]): string =>
  parts.length === 1
    ? parts[0]
    : `${parts.slice(0, -1).join(', ')} e ${parts.at(-1)}`;

/**
 * Uma frase com tudo o que falta, e só com o que falta.
 *
 * @example missingText(details, { fields: ['amount', 'item', 'place'], line: 0 }, context) // 'Quanto foi, qual tamanho e em qual lugar?'
 */
export function missingText(
  details: ExpenseDetails,
  missing: Missing,
  context: MissingContext,
): string {
  const { fields, line } = missing;
  if (['start', 'amount', 'place'].every((f) => fields.some((x) => x === f)))
    return START_TEXT;
  const sentence = joined(
    fields.map((field) => partOf(field, details, line, context)),
  );
  const question = `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}?`;
  return [question, ...hintsOf(missing, details, context)].join('\n');
}
