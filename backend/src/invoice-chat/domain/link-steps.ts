import { BadRequestException } from '@nestjs/common';
import { toCents } from '../../common/money.js';
import { fromMilli } from '../../common/quantity.js';
import type { NfceItem } from '../../nfce/nfce-invoice.js';
import type { InvoiceSupplyLink } from '../../purchases/invoice-stock-entry.js';
import type { ChosenLink } from '../../purchases/purchases.api.js';
import type { DraftChoices, LinkingStep, NoteInChat } from './draft-choices.js';

// A ligação de itens passo a passo (2026-12-31): cada função devolve escolhas novas, sem gravar nada.

/**
 * Itens que o bot oferece para ligar: um por código, sem os que a pessoa mandou não ligar, do mais caro ao mais barato.
 *
 * @example linkableItems(draft, summary.unlinkedPositions).length // 2
 */
export function linkableItems(
  { invoice, choices }: NoteInChat,
  unlinkedPositions: readonly number[],
): NfceItem[] {
  const seen = new Set(choices.skippedCodes);
  return invoice.items
    .filter(({ position }) => unlinkedPositions.includes(position))
    .sort((a, b) => toCents(b.total) - toCents(a.total))
    .filter(({ code }) => !seen.has(code) && seen.add(code));
}

/**
 * Abre as perguntas. Lança 400 se o item não existe ou está fora da lanchonete.
 *
 * @example startLinking(draft, [4], until).linking // { queue: [4], done: [], supplyId: null, until }
 */
export function startLinking(
  { invoice, choices }: NoteInChat,
  queue: number[],
  until: string,
): DraftChoices {
  const { items } = invoice;
  for (const position of queue) {
    if (position < 1 || position > items.length)
      throw new BadRequestException(
        `Item ${position} não existe na nota (itens 1 a ${items.length})`,
      );
    if (choices.outsidePositions.includes(position))
      throw new BadRequestException(
        `O item ${position} está fora da lanchonete. Se for da lanchonete, escreva dentro ${position} antes de ligar.`,
      );
  }
  return { ...choices, linking: { queue, done: [], supplyId: null, until } };
}

/** O item da pergunta atual; nulo sem ligação em andamento. */
export function askedItem({ invoice, choices }: NoteInChat): NfceItem | null {
  const position = choices.linking?.queue.at(0);
  return invoice.items.find((item) => item.position === position) ?? null;
}

/** Todas as linhas da nota com o mesmo código: a resposta vale para elas. */
export const positionsOfCode = (
  { invoice }: Pick<NoteInChat, 'invoice'>,
  code: string,
): number[] =>
  invoice.items
    .filter((item) => item.code === code)
    .map(({ position }) => position);

const advanced = (linking: LinkingStep | null): LinkingStep | null =>
  linking && {
    ...linking,
    queue: linking.queue.slice(1),
    done: [...linking.done, ...linking.queue.slice(0, 1)],
    supplyId: null,
  };

/**
 * Guarda a ligação do item atual e passa ao próximo.
 *
 * @example withLink(choices, link).links // [link]
 */
export function withLink(
  choices: DraftChoices,
  link: ChosenLink,
): DraftChoices {
  const { links, skippedCodes, linking } = choices;
  return {
    ...choices,
    links: [...links.filter(({ code }) => code !== link.code), link],
    skippedCodes: skippedCodes.filter((code) => code !== link.code),
    linking: advanced(linking),
  };
}

/**
 * "Não ligar": o código não volta a ser oferecido nesta loja.
 *
 * @example withSkip(choices, '1003').skippedCodes // ['1003']
 */
export function withSkip(choices: DraftChoices, code: string): DraftChoices {
  const { links, skippedCodes, linking } = choices;
  return {
    ...choices,
    links: links.filter((link) => link.code !== code),
    skippedCodes: [...skippedCodes.filter((known) => known !== code), code],
    linking: advanced(linking),
  };
}

/** "É de fora da lanchonete": as linhas do código saem do gasto. */
export function withOutside(
  choices: DraftChoices,
  positions: number[],
): DraftChoices {
  const outside = new Set([...choices.outsidePositions, ...positions]);
  return {
    ...choices,
    outsidePositions: [...outside].sort((a, b) => a - b),
    linking: advanced(choices.linking),
  };
}

/** "Parar por aqui": o que já foi escolhido fica. */
export const withoutQueue = (choices: DraftChoices): DraftChoices => ({
  ...choices,
  linking: choices.linking && { ...choices.linking, queue: [], supplyId: null },
});

/**
 * Ligações da conversa que alguém mudou em Compras depois da escolha: vale o que está lá.
 *
 * @example staleLinks(choices, stored).map(({ code }) => code) // ['1003']
 */
export function staleLinks(
  { links }: DraftChoices,
  stored: readonly InvoiceSupplyLink[],
): ChosenLink[] {
  const current = new Map(stored.map((link) => [link.code, link.supplyId]));
  return links.filter(({ code, supplyId, replaces }) => {
    const now = current.get(code) ?? null;
    return now !== replaces && now !== supplyId;
  });
}

const SMALLER = /^(?:g|gr|ml)$/;
const COUNT_UNITS: Readonly<Record<string, RegExp>> = {
  un: /^(?:un|und|unid|unidades?)$/,
  kg: /^(?:kg|quilos?|kilos?)$/,
  L: /^(?:l|lts?|litros?)$/,
};
const TYPED_QUANTITY = /^(\d{1,6})(?:[.,](\d{1,3}))?\s*(\p{L}*)$/u;

/** A linha da nota já vem na unidade de contagem do insumo pesado ou medido: cada 1 da nota é 1. */
export const isCountedAlike = (lineUnit: string, countUnit: string): boolean =>
  countUnit !== 'un' &&
  Boolean(COUNT_UNITS[countUnit]?.test(lineUnit.trim().toLowerCase()));

/**
 * Quanto vem em cada unidade da nota, na unidade de contagem; nulo se o texto não diz.
 *
 * @example readBaseQuantity('500 g', 'kg') // '0.5'
 */
export function readBaseQuantity(
  text: string,
  countUnit: string,
): string | null {
  const match = TYPED_QUANTITY.exec(text.trim().toLowerCase());
  if (!match) return null;
  const [, whole, decimals = '', unit] = match;
  const milli = Number(whole) * 1000 + Number(decimals.padEnd(3, '0'));
  if (milli === 0) return null;
  if (unit === '' || COUNT_UNITS[countUnit]?.test(unit))
    return fromMilli(milli);
  const isSmaller = countUnit !== 'un' && SMALLER.test(unit) && !decimals;
  return isSmaller ? fromMilli(Number(whole)) : null;
}
