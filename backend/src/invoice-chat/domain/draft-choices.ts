import { BadRequestException } from '@nestjs/common';
import type { ItemDiscount } from '../../expenses/expenses.api.js';
import {
  checkedBusinessDiscount,
  withItemDiscounts,
} from '../../expenses/outside-items.js';
import type { NfceInvoice } from '../../nfce/nfce-invoice.js';
import type { InvoiceCommand } from './invoice-command.js';

/** O que já foi escolhido para a nota em conversa. */
export interface DraftChoices {
  outsidePositions: number[];
  itemDiscounts: ItemDiscount[];
  /** Itens que a pessoa tirou do estoque. */
  excludedStock: number[];
  /** Nulo: mercado novo, ainda sem tipo escolhido. */
  expenseTypeId: number | null;
  description: string;
  /** Noite do gasto, fixada na leitura: passar da meia-noite não muda o dia calado. */
  businessDate: string;
}

/** Nota lida, à espera da confirmação. */
export interface InvoiceDraft {
  id: number;
  userId: number;
  invoice: NfceInvoice;
  choices: DraftChoices;
  version: number;
}

/** Correções que dependem só da nota. O tipo fica com o serviço, que tem a lista deles. */
export type DraftEdit = Extract<
  InvoiceCommand,
  {
    kind:
      'outside' | 'inside' | 'discount' | 'withoutStock' | 'withStock' | 'date';
  }
>;

type NoteInChat = Pick<InvoiceDraft, 'invoice' | 'choices'>;

/** Anos para trás à procura do dia: 29/02 pode estar a até 8 (1896 a 1904). */
const YEARS_BACK = 8;

/**
 * As escolhas depois da correção. Lança 400 com o recebido e o esperado em item que não existe,
 * desconto maior que o permitido ou dia que não existe; 422 com a nota inteira de fora.
 *
 * @example applyCommand(draft, { kind: 'outside', positions: [4] }, '2026-12-23').outsidePositions // [4]
 */
export function applyCommand(
  { invoice, choices }: NoteInChat,
  command: DraftEdit,
  today: string,
): DraftChoices {
  if (command.kind === 'date')
    return { ...choices, businessDate: latestDate(command, today) };
  if (command.kind === 'discount') {
    assertItemsExist([command.position], invoice);
    return checked(invoice, withDiscount(choices, command));
  }
  const all = invoice.items.map((item) => item.position);
  const positions = command.positions === 'all' ? all : command.positions;
  assertItemsExist(positions, invoice);
  return checked(invoice, withMarks(choices, command.kind, positions));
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

/** As mesmas regras do Caixa: desconto até o do item e o da nota, e nunca a nota inteira de fora. */
function checked(invoice: NfceInvoice, choices: DraftChoices): DraftChoices {
  checkedBusinessDiscount(
    withItemDiscounts(invoice.items, choices.itemDiscounts),
    choices.outsidePositions,
    invoice.discount,
  );
  return choices;
}

function assertItemsExist(positions: number[], { items }: NfceInvoice): void {
  const unknown = positions.find((p) => p < 1 || p > items.length);
  if (unknown === undefined) return;
  throw new BadRequestException(
    `Item ${unknown} não existe na nota (itens 1 a ${items.length})`,
  );
}

/** O dia e mês mais recentes que não são futuros. */
function latestDate(
  { day, month }: Extract<DraftEdit, { kind: 'date' }>,
  today: string,
): string {
  const dayMonth = [month, day].map((n) => String(n).padStart(2, '0'));
  const thisYear = Number(today.slice(0, 4));
  for (let year = thisYear; year >= thisYear - YEARS_BACK; year -= 1) {
    const date = [year, ...dayMonth].join('-');
    if (isRealDate(date) && date <= today) return date;
  }
  throw new BadRequestException(
    `Dia inválido: recebido ${day}/${month}, esperado um dia que existe, como dia 22/12`,
  );
}

/** 31/02 viraria 03/03 no `Date`: só vale a data que volta igual. */
function isRealDate(date: string): boolean {
  const moment = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(moment.getTime())) return false;
  return moment.toISOString().startsWith(date);
}
