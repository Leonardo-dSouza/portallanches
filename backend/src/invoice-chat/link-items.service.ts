import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../common/clock.js';
import { cnpjRootOf } from '../expenses/vendor-display.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { PurchaseDocument, NfceItem } from '../nfce/nfce-invoice.js';
import {
  INVOICE_LINKING,
  type InvoiceLinking,
  type LinkableSupply,
} from '../purchases/purchases.api.js';
import {
  packageGuesses,
  suggestSupplies,
  suppliesNamed,
} from '../purchases/supply-suggestion.js';
import type { PressedButton } from './domain/chat-replies.js';
import type { DraftChoices, InvoiceDraft } from './domain/draft-choices.js';
import {
  MAX_SUGGESTIONS,
  packageQuestion,
  supplyQuestion,
} from './domain/link-questions.js';
import {
  askedItem,
  isCountedAlike,
  positionsOfCode,
  readBaseQuantity,
  staleLinks,
  startLinking,
  withLink,
  withoutQueue,
  withOutside,
  withSkip,
} from './domain/link-steps.js';
import type { InvoiceReply } from './invoice-chat.api.js';

/** O mesmo prazo das perguntas do lançamento escrito: depois dele, o texto volta a ser pergunta ao assistente. */
const ANSWER_WINDOW_MS = 10 * 60 * 1000;
const PRODUCT_NAME_MAX = 60;
const STOP = /^parar(?: por aqui)?$/i;
const SKIP = /^(?:pular|n[aã]o ligar)$/i;
const OUTSIDE = /^(?:[eé] )?de fora(?: da lanchonete)?$/i;

type Answer = Pick<PressedButton, 'action' | 'value'>;

/** O que o texto escrito quer: uma resposta, ou os insumos para escolher de novo. */
export type TypedLink =
  | { kind: 'answer'; choices: DraftChoices }
  | { kind: 'ask'; reply: InvoiceReply };

/** Pergunta e resposta da ligação de item a insumo. Não grava nada antes do Confirmar da nota. */
@Injectable()
export class LinkItemsService {
  constructor(
    @Inject(INVOICE_LINKING) private readonly linking: InvoiceLinking,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /**
   * Os códigos da nota que a pessoa já mandou não ligar nesta loja.
   *
   * @example await links.skippedCodes(invoice) // ['1003']
   */
  skippedCodes(invoice: PurchaseDocument): Promise<string[]> {
    return this.linking.skippedCodes(...storeCodesOf(invoice));
  }

  /**
   * @example links.begin(draft, [3, 2]).linking?.queue // [3, 2]
   */
  begin(draft: InvoiceDraft, positions: number[]): DraftChoices {
    if (positions.length === 0)
      throw new BadRequestException(
        'Não falta ligar nenhum item. Para trocar uma ligação, escreva ligar e o número do item, como ligar 4.',
      );
    return startLinking(draft, positions, this.until());
  }

  /**
   * A pergunta do item atual: o insumo ou, com ele escolhido, quanto vem em cada unidade.
   *
   * @example (await links.question(draft)).list?.button // 'Escolher insumo'
   */
  async question(draft: InvoiceDraft, notice = ''): Promise<InvoiceReply> {
    const item = requiredItem(draft);
    const supplies = await this.linking.linkableSupplies();
    const { linking } = draft.choices;
    const chosen = supplies.find(({ id }) => id === linking?.supplyId);
    if (chosen)
      return packageQuestion(
        draft,
        chosen,
        packageGuesses(item.description, chosen),
        notice,
      );
    const ids = suggestSupplies(item.description, supplies, MAX_SUGGESTIONS);
    return this.supplyList(draft, pick(supplies, ids), notice);
  }

  /**
   * @example (await links.press(draft, { action: 'pular', value: '' })).skippedCodes // ['1003']
   */
  async press(
    draft: InvoiceDraft,
    { action, value }: Answer,
  ): Promise<DraftChoices> {
    const { choices } = draft;
    const item = requiredItem(draft);
    switch (action) {
      case 'insumo':
        return this.withSupply(draft, item, Number(value));
      case 'embalagem':
        return this.withPackage(draft, item, value);
      case 'pular':
        return this.awaiting(withSkip(choices, item.code));
      case 'fora':
        return this.awaiting(
          withOutside(choices, positionsOfCode(draft, item.code)),
        );
      default:
        return withoutQueue(choices);
    }
  }

  /**
   * O texto escrito com a pergunta aberta. Nulo num número solto enquanto falta o insumo: é escolha do menu do
   * assistente.
   *
   * @example await links.typed(draft, 'água com gás 500ml')
   */
  async typed(draft: InvoiceDraft, text: string): Promise<TypedLink | null> {
    const typed = text.trim().replace(/[.!]+$/, '');
    const action = actionIn(typed);
    if (action) return this.answer(draft, { action, value: '' });
    if (draft.choices.linking?.supplyId) return this.typedPackage(draft, typed);
    return /^\d+[.)]?$/.test(typed) ? null : this.typedSupply(draft, typed);
  }

  /**
   * As escolhas sem as ligações que alguém trocou em Compras durante a conversa; nulo se nenhuma mudou.
   *
   * @example await links.withoutStale(draft) // null
   */
  async withoutStale({
    invoice,
    choices,
  }: InvoiceDraft): Promise<DraftChoices | null> {
    if (choices.links.length === 0) return null;
    const stored = await this.linking.storedLinks(...storeCodesOf(invoice));
    const stale = staleLinks(choices, stored);
    if (stale.length === 0) return null;
    const links = choices.links.filter((link) => !stale.includes(link));
    return { ...choices, links, linking: null };
  }

  /** Na transação do gasto: grava as ligações e lembra o que não ligar. */
  saveIn(
    tx: Prisma.TransactionClient,
    { userId, invoice, choices }: InvoiceDraft,
  ): Promise<void> {
    const { links, skippedCodes } = choices;
    const cnpjRoot = cnpjRootOf(invoice.issuerCnpj);
    return this.linking.saveAll(tx, { cnpjRoot, userId, links, skippedCodes });
  }

  private async answer(
    draft: InvoiceDraft,
    answer: Answer,
  ): Promise<TypedLink> {
    return { kind: 'answer', choices: await this.press(draft, answer) };
  }

  private async typedPackage(
    draft: InvoiceDraft,
    typed: string,
  ): Promise<TypedLink> {
    const supply = await this.supplyOf(draft.choices.linking?.supplyId ?? 0);
    const quantity = readBaseQuantity(typed, supply.countUnit);
    if (quantity)
      return this.answer(draft, { action: 'embalagem', value: quantity });
    const notice = `Não entendi "${typed.slice(0, 40)}". Escreva só o número, como 12.`;
    return { kind: 'ask', reply: await this.question(draft, notice) };
  }

  /** Um insumo só com esse nome: é ele. Vários ou nenhum: a pessoa escolhe na lista. */
  private async typedSupply(
    draft: InvoiceDraft,
    typed: string,
  ): Promise<TypedLink> {
    const supplies = await this.linking.linkableSupplies();
    const named = suppliesNamed(typed, supplies);
    if (named.length === 1)
      return this.answer(draft, { action: 'insumo', value: String(named[0]) });
    const ids =
      named.length > 0
        ? named
        : suggestSupplies(typed, supplies, MAX_SUGGESTIONS);
    const quoted = `"${typed.slice(0, 40)}"`;
    const notice =
      named.length > MAX_SUGGESTIONS
        ? `Há ${named.length} insumos com ${quoted}. Escreva mais do nome ou escolha.`
        : named.length > 0
          ? `Achei ${named.length} insumos com ${quoted}.`
          : `Não achei insumo chamado ${quoted}.`;
    const reply = await this.supplyList(draft, pick(supplies, ids), notice);
    return { kind: 'ask', reply };
  }

  private async supplyList(
    draft: InvoiceDraft,
    supplies: LinkableSupply[],
    notice: string,
  ): Promise<InvoiceReply> {
    const { code } = requiredItem(draft);
    const isLinked = (await this.linkedSupply(draft, code)) !== null;
    return supplyQuestion(draft, supplies, { isLinked, notice });
  }

  /** O insumo pesado numa linha já em kg não precisa da segunda pergunta. */
  private async withSupply(
    draft: InvoiceDraft,
    item: NfceItem,
    supplyId: number,
  ): Promise<DraftChoices> {
    const { countUnit } = await this.supplyOf(supplyId);
    const { linking } = draft.choices;
    const chosen = {
      ...draft.choices,
      linking: linking && { ...linking, supplyId },
    };
    return isCountedAlike(item.unit, countUnit)
      ? this.withPackage({ ...draft, choices: chosen }, item, '1')
      : this.awaiting(chosen);
  }

  private async withPackage(
    draft: InvoiceDraft,
    { code, unit, description }: NfceItem,
    baseQuantity: string,
  ): Promise<DraftChoices> {
    const { choices } = draft;
    const supply = await this.supplyOf(choices.linking?.supplyId ?? 0);
    const productName = description.trim().slice(0, PRODUCT_NAME_MAX).trim();
    const link = {
      code,
      unit,
      supplyId: supply.id,
      supplyName: supply.name,
      countUnit: supply.countUnit,
      deductOnSale: supply.deductOnSale,
      baseQuantity,
      productName: productName.length > 1 ? productName : supply.name,
      replaces: await this.linkedSupply(draft, code),
    };
    return this.awaiting(withLink(choices, link));
  }

  /** O insumo que o código já tem gravado; nulo se nenhum. */
  private async linkedSupply(
    { invoice }: InvoiceDraft,
    code: string,
  ): Promise<number | null> {
    const cnpjRoot = cnpjRootOf(invoice.issuerCnpj);
    const [stored] = await this.linking.storedLinks(cnpjRoot, [code]);
    return stored?.supplyId ?? null;
  }

  private async supplyOf(id: number): Promise<LinkableSupply> {
    const supplies = await this.linking.linkableSupplies();
    const supply = supplies.find((candidate) => candidate.id === id);
    if (supply) return supply;
    throw new BadRequestException(
      `Esse insumo não está mais ativo: recebido ${id}, esperado um da lista. Escreva ligar para escolher outro`,
    );
  }

  private until(): string {
    return new Date(this.clock().getTime() + ANSWER_WINDOW_MS).toISOString();
  }

  private awaiting(choices: DraftChoices): DraftChoices {
    const { linking } = choices;
    return {
      ...choices,
      linking: linking && { ...linking, until: this.until() },
    };
  }
}

function actionIn(typed: string): PressedButton['action'] | null {
  if (STOP.test(typed)) return 'parar';
  if (SKIP.test(typed)) return 'pular';
  return OUTSIDE.test(typed) ? 'fora' : null;
}

function requiredItem(draft: InvoiceDraft): NfceItem {
  const item = askedItem(draft);
  if (item) return item;
  throw new BadRequestException(
    'Essa pergunta já foi respondida. Escreva ligar para continuar',
  );
}

const storeCodesOf = ({
  issuerCnpj,
  items,
}: PurchaseDocument): [cnpjRoot: string, codes: string[]] => [
  cnpjRootOf(issuerCnpj),
  [...new Set(items.map(({ code }) => code))],
];

/** Na ordem pedida, e não na do cadastro. */
const pick = (
  supplies: readonly LinkableSupply[],
  ids: readonly number[],
): LinkableSupply[] =>
  ids.flatMap((id) => supplies.find((supply) => supply.id === id) ?? []);
