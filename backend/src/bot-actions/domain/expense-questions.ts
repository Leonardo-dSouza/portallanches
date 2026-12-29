import type { ActionReply } from '../bot-actions.api.js';
import type { ControlledSupply } from '../../expenses/expenses.api.js';
import { actionId, choiceButton, listRow } from './action-buttons.js';
import type { ActionDraft, AskedField } from './expense-draft.js';
import { needsLineAmounts } from './expense-money.js';

/** 9 e mais uma linha: "Outro, só o gasto" ou "Mais tipos". */
const ROWS_PER_PAGE = 9;
export const ONLY_EXPENSE = 'outro';
export const SKIP_PLACE = 'pular';
export const START_TEXT =
  'O que foi, quanto e de onde? Exemplo: gelo 20 no Mercado Exemplo';
export const ITEM_TEXT = 'Mande o item certo, como gelo.';
export const AMOUNT_TEXT = 'Quanto foi? Exemplo: 35 ou 35,90';
export const DISCOUNT_TEXT =
  'Mande o desconto em reais, como 5,00. Para tirar, mande 0.';
export const DATE_TEXT = 'Mande o dia, como 29/12.';

type Named = { id: number; name: string };

/** Resposta só de texto. */
export const plainReply = (text: string): ActionReply => ({
  text,
  buttons: [],
  list: null,
});

/** Um texto antes de outra resposta, que mantém os botões e a lista. */
export const prefixed = (text: string, reply: ActionReply): ActionReply => ({
  ...reply,
  text: `${text}\n\n${reply.text}`,
});

/**
 * Lista dos insumos que combinam, com a saída para quem não quer mexer no estoque.
 *
 * @example itemQuestion(draft, 0, [{ id: 10, name: 'Pão de hambúrguer' }]).text // 'Qual item é?'
 */
export function itemQuestion(
  draft: ActionDraft,
  line: number,
  options: readonly Named[],
): ActionReply {
  if (draft.details.lines[line].name === '') return plainReply(START_TEXT);
  if (options.length === 0) return plainReply(correctItemText(draft, line));
  const rows = options
    .slice(0, ROWS_PER_PAGE)
    .map(({ id, name }) => listRow(actionId(draft, 'item', String(id)), name));
  const other = listRow(
    actionId(draft, 'item', ONLY_EXPENSE),
    'Outro, só o gasto',
  );
  const hint =
    options.length > ROWS_PER_PAGE
      ? ' Se não estiver na lista, escreva mais do nome.'
      : '';
  return {
    text: `${whichItem(draft, line)}${hint}`,
    buttons: [],
    list: { button: 'Escolher', sections: [{ rows: [...rows, other] }] },
  };
}

function correctItemText({ details }: ActionDraft, line: number): string {
  if (details.lines.length === 1) return ITEM_TEXT;
  const { supply, typed } = details.lines[line];
  return `Mande o certo no lugar de "${supply?.name ?? typed}", como 2 gelo. Para tirar da compra, mande tirar.`;
}

const EACH_EXAMPLE = [60, 56, 27, 30, 12, 18, 45, 9, 24, 15];

/**
 * O valor: um número, ou um para cada item na ordem.
 *
 * @example amountQuestion(draftOfThree).text // 'Quanto foi? Mande o total, como 150, ou o valor de cada um …'
 */
export function amountQuestion({ details }: ActionDraft): ActionReply {
  const count = details.lines.length;
  if (count === 1) return plainReply(AMOUNT_TEXT);
  const each = `o valor de cada um na ordem, como ${EACH_EXAMPLE.slice(0, count).join(', ')}`;
  return plainReply(
    needsLineAmounts(details)
      ? `Quanto foi cada item? Mande ${each}`
      : `Quanto foi? Mande o total, como 150, ou ${each}`,
  );
}

/** Em qual linha está o erro: a escolha leva o campo e o número dela. */
export function lineQuestion(
  draft: ActionDraft,
  field: 'item' | 'quantity',
): ActionReply {
  const rows = draft.details.lines.flatMap(({ supply, typed }, index) =>
    field === 'quantity' && !supply
      ? []
      : listRow(
          actionId(draft, 'linha', `${field}.${index}`),
          `${index + 1}. ${supply?.name ?? typed}`,
        ),
  );
  return {
    text: 'Em qual item?',
    buttons: [],
    list: { button: 'Escolher', sections: [{ rows }] },
  };
}

function whichItem({ details }: ActionDraft, line: number): string {
  const { lines } = details;
  if (lines.length === 1) return 'Qual item é?';
  return `Item ${line + 1} de ${lines.length}, "${lines[line].name}": qual é?`;
}

/** Plural simples para o exemplo: "caixa" vira "caixas", "galão" fica "galões". */
function pluralOf(word: string): string {
  const lower = word.toLowerCase();
  if (lower.endsWith('ão')) return `${lower.slice(0, -2)}ões`;
  if (lower.endsWith('m')) return `${lower.slice(0, -1)}ns`;
  return lower.endsWith('s') ? lower : `${lower}s`;
}

/**
 * As medidas que o insumo aceita, para o exemplo e para o aviso de embalagem que não existe.
 *
 * @example unitsOf({ countUnit: 'un', packages: [{ name: 'Caixa', quantity: '6' }] }) // ['caixas', 'un']
 */
export const unitsOf = ({
  countUnit,
  packages,
}: Pick<ControlledSupply, 'countUnit' | 'packages'>): string[] => [
  ...packages.map(({ name }) => pluralOf(name)),
  countUnit,
];

/**
 * @example quantityQuestion(draft, supply).text // 'Quanto entrou? Exemplos: 2 pacotes, 24 un'
 */
export function quantityQuestion(
  { details }: ActionDraft,
  supply: ControlledSupply,
): ActionReply {
  const units = unitsOf(supply);
  const examples = units.map((unit, index) =>
    index === units.length - 1 ? `24 ${unit}` : `2 ${unit}`,
  );
  const of = details.lines.length > 1 ? ` de ${supply.name}` : '';
  const label = examples.length > 1 ? 'Exemplos' : 'Exemplo';
  return plainReply(`Quanto entrou${of}? ${label}: ${examples.join(', ')}`);
}

/**
 * Os tipos em páginas, numerados como o `tipo 2` escrito espera.
 *
 * @example typeQuestion(draft, types, 0).list?.sections[0].rows[0].title // '1. Mercadoria'
 */
export function typeQuestion(
  draft: ActionDraft,
  types: readonly Named[],
  page: number,
): ActionReply {
  const size = types.length <= ROWS_PER_PAGE + 1 ? types.length : ROWS_PER_PAGE;
  const start = page * size;
  const end = start + size;
  const rows = types
    .map(({ id, name }, index) =>
      listRow(actionId(draft, 'tipo', String(id)), `${index + 1}. ${name}`),
    )
    .slice(start, end);
  const more = listRow(
    actionId(draft, 'tipos', String(page + 1)),
    'Mais tipos',
  );
  if (end < types.length) rows.push(more);
  return {
    text: 'Qual é o tipo do gasto?',
    buttons: [],
    list: { button: 'Escolher tipo', sections: [{ rows }] },
  };
}

/** Uma pergunta só para o lugar e o desconto; o botão traz o lugar da última vez. */
export function placeQuestion(
  draft: ActionDraft,
  lastPlace: string | null,
): ActionReply {
  const skip = choiceButton(actionId(draft, 'lugar', SKIP_PLACE), 'Pular');
  const last =
    lastPlace === null
      ? []
      : [choiceButton(actionId(draft, 'lugar', `=${lastPlace}`), lastPlace)];
  const hint =
    draft.details.discount === null
      ? ' Se teve desconto, escreva junto: Padaria Exemplo, desconto 5'
      : '';
  return {
    text: `De onde foi?${hint}`,
    buttons: [...last, skip],
    list: null,
  };
}

const FIELD_NAMES: Record<AskedField, string> = {
  item: 'Item',
  quantity: 'Quantidade',
  amount: 'Valor',
  discount: 'Desconto',
  place: 'Lugar',
  type: 'Tipo',
  date: 'Noite',
};

export const isField = (text: string): text is AskedField =>
  Object.hasOwn(FIELD_NAMES, text);

/** O que dá para corrigir; quantidade só existe em compra com estoque. */
export function fixQuestion(draft: ActionDraft): ActionReply {
  const hasSupply = draft.details.lines.some(({ supply }) => supply !== null);
  const rows = Object.entries(FIELD_NAMES)
    .filter(([field]) => field !== 'quantity' || hasSupply)
    .map(([field, title]) => ({ id: actionId(draft, 'campo', field), title }));
  return {
    text: 'O que está errado?',
    buttons: [],
    list: { button: 'Escolher', sections: [{ rows }] },
  };
}
