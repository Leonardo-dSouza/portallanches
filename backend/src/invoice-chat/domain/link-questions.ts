import { formatQuantity } from '../../assistant/domain/card-format.js';
import {
  choiceButton,
  listRow,
  type ChatChoice,
  type ChatList,
} from '../../common/chat-choice.js';
import type { InvoiceEntrySummary } from '../../expenses/expenses.api.js';
import type { LinkableSupply } from '../../purchases/purchases.api.js';
import type { InvoiceReply } from '../invoice-chat.api.js';
import { plainMoney } from './change-lines.js';
import { invoiceButtonId, type InvoiceButtonAction } from './chat-replies.js';
import type { InvoiceDraft, NoteInChat } from './draft-choices.js';
import { unstyled } from './invoice-summary.js';
import { askedItem, positionsOfCode } from './link-steps.js';

/** Com as três saídas, a lista chega às 10 linhas da Meta. */
export const MAX_SUGGESTIONS = 7;

const itemsLabel = (positions: readonly number[]): string =>
  positions.length === 1
    ? `Item ${positions[0]}`
    : `Itens ${positions.slice(0, -1).join(', ')} e ${positions.at(-1)}`;

/** "1 de 2" e o item, com todas as linhas em que o código aparece. */
function itemHeader(draft: InvoiceDraft): string[] {
  const item = askedItem(draft);
  const { linking, outsidePositions } = draft.choices;
  if (!item || !linking) return [];
  const { queue, done } = linking;
  const total = queue.length + done.length;
  const positions = positionsOfCode(draft, item.code).filter(
    (position) => !outsidePositions.includes(position),
  );
  const amount = `${formatQuantity(item.quantity)} ${item.unit.toLowerCase()}`;
  const line = [
    itemsLabel(positions),
    amount,
    unstyled(item.description),
    plainMoney(item.total),
  ].join(' · ');
  return [...(total > 1 ? [`*${done.length + 1} de ${total}*`] : []), line, ''];
}

const HOW_MANY: Readonly<Record<string, string>> = {
  un: 'Quantas unidades',
  L: 'Quantos litros',
};

/** O aviso, se houver, o item e a pergunta. */
const questionText = (
  draft: InvoiceDraft,
  notice: string,
  asked: string[],
): string =>
  [...(notice ? [notice, ''] : []), ...itemHeader(draft), ...asked].join('\n');

/** As saídas da pergunta. A ligação que já existe não se apaga daqui: sem "Não ligar". */
function exitRows(draft: InvoiceDraft, isLinked: boolean): ChatChoice[] {
  const row = (action: InvoiceButtonAction, title: string) => ({
    id: invoiceButtonId(draft, action),
    title,
  });
  return [
    ...(isLinked ? [] : [row('pular', 'Não ligar')]),
    row('fora', 'É de fora da lanchonete'),
    row('parar', 'Parar por aqui'),
  ];
}

/**
 * "Qual é o insumo?", com as sugestões numa lista.
 *
 * @example supplyQuestion(draft, supplies, { isLinked: false }).list?.button // 'Escolher insumo'
 */
export function supplyQuestion(
  draft: InvoiceDraft,
  supplies: readonly Pick<LinkableSupply, 'id' | 'name'>[],
  { isLinked, notice = '' }: { isLinked: boolean; notice?: string },
): InvoiceReply {
  return {
    text: questionText(draft, notice, [
      'Qual é o insumo? Escolha na lista ou escreva o nome.',
    ]),
    buttons: [],
    list: {
      button: 'Escolher insumo',
      sections: supplySections(draft, supplies, isLinked),
    },
  };
}

function supplySections(
  draft: InvoiceDraft,
  supplies: readonly Pick<LinkableSupply, 'id' | 'name'>[],
  isLinked: boolean,
): ChatList['sections'] {
  const others = exitRows(draft, isLinked);
  if (supplies.length === 0) return [{ rows: others }];
  const rows = supplies
    .slice(0, MAX_SUGGESTIONS)
    .map(({ id, name }) =>
      listRow(invoiceButtonId(draft, 'insumo', String(id)), name),
    );
  return [
    { title: 'Insumos parecidos', rows },
    { title: 'Outras opções', rows: others },
  ];
}

/**
 * "Quantas un vêm em cada UN da nota?", com até 3 palpites.
 *
 * @example packageQuestion(draft, supply, ['50', '1']).buttons.map(({ title }) => title) // ['50', '1']
 */
export function packageQuestion(
  draft: InvoiceDraft,
  { name, countUnit }: Pick<LinkableSupply, 'name' | 'countUnit'>,
  guesses: readonly string[],
  notice = '',
): InvoiceReply {
  const unit = askedItem(draft)?.unit.toUpperCase() ?? '';
  return {
    text: questionText(draft, notice, [
      `${HOW_MANY[countUnit] ?? `Quantos ${countUnit}`} de ${name} vêm em cada ${unit} da nota?`,
      'Toque ou escreva o número.',
    ]),
    buttons: guesses.map((quantity) =>
      choiceButton(
        invoiceButtonId(draft, 'embalagem', quantity),
        `${formatQuantity(quantity)} ${countUnit}`,
      ),
    ),
  };
}

/**
 * O que ficou decidido, uma linha por item respondido.
 *
 * @example linkedLines(draft, [3], summary) // ['Item 3: Água com gás 500ml, entram 12 un']
 */
export function linkedLines(
  note: NoteInChat,
  done: readonly number[],
  summary: Pick<InvoiceEntrySummary, 'stockCandidates'>,
): string[] {
  const codes = note.invoice.items
    .filter(({ position }) => done.includes(position))
    .map(({ code }) => code);
  return note.invoice.items
    .filter(({ code }) => codes.includes(code))
    .map(
      ({ position, code }) =>
        `Item ${position}: ${outcomeOf(note, position, code, summary)}`,
    );
}

function outcomeOf(
  { choices }: NoteInChat,
  position: number,
  code: string,
  { stockCandidates }: Pick<InvoiceEntrySummary, 'stockCandidates'>,
): string {
  if (choices.outsidePositions.includes(position)) return 'fora da lanchonete';
  const link = choices.links.find((chosen) => chosen.code === code);
  if (!link) return 'sem ligação, não pergunto de novo nesta loja';
  if (!link.deductOnSale)
    return `${link.supplyName}, só no gasto (sem controle de estoque)`;
  const entering = stockCandidates.find((c) => c.position === position);
  if (!entering || choices.excludedStock.includes(position))
    return `${link.supplyName}, não entra no estoque`;
  const { quantity, countUnit } = entering;
  const verb = quantity === '1' ? 'entra' : 'entram';
  return `${link.supplyName}, ${verb} ${formatQuantity(quantity)} ${countUnit}`;
}
