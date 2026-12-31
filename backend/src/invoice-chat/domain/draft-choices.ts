import { BadRequestException } from '@nestjs/common';
import { latestDate } from '../../common/latest-date.js';
import type { ItemDiscount } from '../../expenses/expenses.api.js';
import {
  checkedBusinessDiscount,
  withItemDiscounts,
} from '../../expenses/outside-items.js';
import type { PurchaseDocument } from '../../nfce/nfce-invoice.js';
import type { ChosenLink } from '../../purchases/purchases.api.js';
import type { InvoiceCommand } from './invoice-command.js';

/** O que já foi escolhido para a nota em conversa. */
export interface DraftChoices {
  outsidePositions: number[];
  itemDiscounts: ItemDiscount[];
  /** Itens que a pessoa tirou do estoque. */
  excludedStock: number[];
  /** Ligações escolhidas na conversa; gravadas só no Confirmar, junto com o gasto. */
  links: ChosenLink[];
  /** Códigos que a pessoa mandou não ligar nesta loja, agora ou em outra nota. */
  skippedCodes: string[];
  /** Nulo: nenhuma pergunta de ligação aberta. */
  linking: LinkingStep | null;
  /** Nulo: mercado novo, ainda sem tipo escolhido. */
  expenseTypeId: number | null;
  description: string;
  /** Noite do gasto, fixada na leitura: passar da meia-noite não muda o dia calado. */
  businessDate: string;
}

/** Perguntas de ligação em andamento, uma por item. */
export interface LinkingStep {
  /** Itens que faltam; o primeiro é o da pergunta atual. */
  queue: number[];
  done: number[];
  /** Nulo: pergunta o insumo. Escolhido, pergunta quanto vem em cada unidade. */
  supplyId: number | null;
  /** Até quando um texto escrito vale como resposta. */
  until: string;
}

/** Nota lida, à espera da confirmação. */
export interface InvoiceDraft {
  id: number;
  userId: number;
  invoice: PurchaseDocument;
  choices: DraftChoices;
  version: number;
}

/** Os comandos que mudam as escolhas. */
export type DraftEdit = Extract<
  InvoiceCommand,
  {
    kind:
      | 'outside'
      | 'inside'
      | 'discount'
      | 'withoutStock'
      | 'withStock'
      | 'type'
      | 'date';
  }
>;

/** O que a correção precisa e não está na nota: a noite de hoje e os tipos ativos, na ordem da lista. */
export interface EditContext {
  today: string;
  types: readonly { id: number }[];
}

export type NoteInChat = Pick<InvoiceDraft, 'invoice' | 'choices'>;

/**
 * As escolhas depois da correção. Lança 400 com o recebido e o esperado em item que não existe,
 * desconto maior que o permitido, tipo ou dia que não existe; 422 com a nota inteira de fora.
 *
 * @example applyCommand(draft, { kind: 'outside', positions: [4] }, { today, types }).outsidePositions // [4]
 */
export function applyCommand(
  note: NoteInChat,
  command: DraftEdit,
  context: EditContext,
): DraftChoices {
  return checkedChoices(note.invoice, changedChoices(note, command, context));
}

/**
 * As escolhas com a correção, ainda sem as regras que olham a nota inteira (`checkedChoices`).
 *
 * @example changedChoices(draft, { kind: 'type', choice: 2 }, { today, types }).expenseTypeId // types[1].id
 */
export function changedChoices(
  { invoice, choices }: NoteInChat,
  command: DraftEdit,
  { today, types }: EditContext,
): DraftChoices {
  if (command.kind === 'date')
    return { ...choices, businessDate: chosenDate(command, today) };
  if (command.kind === 'type')
    return { ...choices, expenseTypeId: typeAt(command.choice, types) };
  if (command.kind === 'discount') {
    assertItemsExist([command.position], invoice);
    return withDiscount(choices, command);
  }
  const all = invoice.items.map((item) => item.position);
  const positions = command.positions === 'all' ? all : command.positions;
  assertItemsExist(positions, invoice);
  return withMarks(choices, command.kind, positions);
}

/**
 * Itens que entram no estoque: os candidatos da nota menos os que a pessoa tirou.
 *
 * @example stockPositionsOf({ ...choices, excludedStock: [2] }, [{ position: 1 }, { position: 2 }]) // [1]
 */
export function stockPositionsOf(
  { excludedStock }: DraftChoices,
  candidates: readonly { position: number }[],
): number[] {
  return candidates
    .map(({ position }) => position)
    .filter((position) => !excludedStock.includes(position));
}

function withMarks(
  choices: DraftChoices,
  kind: 'outside' | 'inside' | 'withoutStock' | 'withStock',
  positions: number[],
): DraftChoices {
  const { outsidePositions, excludedStock } = choices;
  switch (kind) {
    case 'outside':
      return {
        ...choices,
        outsidePositions: plus(outsidePositions, positions),
      };
    case 'inside':
      return {
        ...choices,
        outsidePositions: minus(outsidePositions, positions),
      };
    case 'withoutStock':
      return { ...choices, excludedStock: plus(excludedStock, positions) };
    case 'withStock':
      return { ...choices, excludedStock: minus(excludedStock, positions) };
  }
}

const plus = (marked: number[], positions: number[]): number[] =>
  [...new Set([...marked, ...positions])].sort((a, b) => a - b);

const minus = (marked: number[], positions: number[]): number[] =>
  marked.filter((position) => !positions.includes(position));

function withDiscount(
  choices: DraftChoices,
  { position, amount }: Extract<DraftEdit, { kind: 'discount' }>,
): DraftChoices {
  const others = choices.itemDiscounts.filter((d) => d.position !== position);
  const itemDiscounts =
    amount === '0.00' ? others : [...others, { position, discount: amount }];
  return { ...choices, itemDiscounts };
}

/**
 * As mesmas regras do Caixa: desconto até o do item e o da nota, e nunca a nota inteira de fora.
 *
 * @example checkedChoices(invoice, choices) // as mesmas escolhas, ou 4xx com o motivo
 */
export function checkedChoices(
  invoice: PurchaseDocument,
  choices: DraftChoices,
): DraftChoices {
  checkedBusinessDiscount(
    withItemDiscounts(invoice.items, choices.itemDiscounts),
    choices.outsidePositions,
    invoice.discount,
  );
  return choices;
}

function assertItemsExist(
  positions: number[],
  { items }: PurchaseDocument,
): void {
  const unknown = positions.find((p) => p < 1 || p > items.length);
  if (unknown === undefined) return;
  throw new BadRequestException(
    `Item ${unknown} não existe na nota (itens 1 a ${items.length})`,
  );
}

function typeAt(choice: number, types: EditContext['types']): number {
  const type = types.at(choice - 1);
  if (choice > 0 && type) return type.id;
  throw new BadRequestException(
    `Tipo de gasto que não existe: recebido ${choice}, esperado de 1 a ${types.length}. Escreva tipo para ver a lista`,
  );
}

function chosenDate(
  { day, month }: Extract<DraftEdit, { kind: 'date' }>,
  today: string,
): string {
  const date = latestDate({ day, month }, today);
  if (date) return date;
  throw new BadRequestException(
    `Dia inválido: recebido ${day}/${month}, esperado um dia que existe, como dia 22/12`,
  );
}
