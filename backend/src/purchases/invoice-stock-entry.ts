import { BadRequestException } from '@nestjs/common';
import { fromMilli, multiplyQuantities, toMilli } from '../common/quantity.js';
import { linkPackageForLine } from './link-unit.js';
import { paidUnitCost } from './price-alert.js';

/** Ligação de um código de nota ao insumo do estoque para entrada pela nota do gasto. */
export interface InvoiceSupplyLink {
  code: string;
  supplyId: number;
  supplyName: string;
  countUnit: string;
  baseQuantity: string;
  /** Unidade da linha em que a ligação foi gravada; nulo = vale para qualquer unidade. */
  unit: string | null;
  deductOnSale: boolean;
}

/**
 * As ligações que valem para a nota em conversa: a escolhida agora ganha da gravada para o mesmo código.
 *
 * @example withChosenLinks(stored, [{ code: '1003', supplyId: 20, … }])
 */
export function withChosenLinks(
  stored: readonly InvoiceSupplyLink[],
  chosen: readonly InvoiceSupplyLink[],
): InvoiceSupplyLink[] {
  const codes = new Set(chosen.map(({ code }) => code));
  return [...stored.filter(({ code }) => !codes.has(code)), ...chosen];
}

/** Linha mínima da nota fiscal usada para calcular candidatos e lotes de entrada. */
export interface StockInvoiceItem {
  position: number;
  code: string;
  quantity: string;
  /** Unidade da linha na nota ("UN", "FD", "Kg"). */
  unit: string;
  unitPrice: string;
  /** Unitário pago, com o desconto do item (2026-12-19); igual ao `unitPrice` sem desconto. */
  paidUnitPrice: string;
}

/** Item da nota elegível para entrar no estoque na confirmação do gasto (sem preço). */
export interface InvoiceStockCandidate {
  position: number;
  supplyId: number;
  supplyName: string;
  quantity: string;
  countUnit: string;
}

/** Escolha enviada pelo gasto para lançar um item da nota no estoque. */
export interface InvoiceStockChoice {
  position: number;
  expiresOn: string | null;
}

/** Lote planejado de item da nota fiscal antes de resolver o `invoiceItemId` no banco. */
export interface PlannedInvoiceStockLot {
  position: number;
  supplyId: number;
  quantity: string;
  expiresOn: string | null;
  unitCost: string;
}

/**
 * Converte a quantidade comprada na nota pela quantidade da embalagem ligada (3 casas).
 *
 * @example calculateLotQuantity('2', '6') // '12'
 */
export function calculateLotQuantity(
  itemQuantity: string,
  baseQuantity: string,
): string {
  const direct = multiplyQuantities(itemQuantity, baseQuantity);
  if (direct !== null) return direct;
  const product = BigInt(toMilli(itemQuantity)) * BigInt(toMilli(baseQuantity));
  return fromMilli(Number((product + 500n) / 1000n));
}

/** Linha da nota sem preço pago: a prévia escolhe candidatos antes de haver desconto digitado. */
type UnpricedStockItem = Omit<StockInvoiceItem, 'paidUnitPrice'>;

/** Item que pode entrar no estoque, com a ligação e a embalagem que valem para a linha. */
interface CandidateEntry<T extends UnpricedStockItem> {
  candidate: InvoiceStockCandidate;
  link: InvoiceSupplyLink;
  item: T;
  baseQuantity: string;
}

function candidateEntry<T extends UnpricedStockItem>(
  item: T,
  outside: Set<number>,
  linksByCode: Map<string, InvoiceSupplyLink>,
): CandidateEntry<T> | null {
  if (outside.has(item.position)) return null;
  const link = linksByCode.get(item.code);
  if (!link || !link.deductOnSale) return null;
  const { baseQuantity } = linkPackageForLine(
    { ...link, label: null },
    item.unit,
  );
  return {
    item,
    link,
    baseQuantity,
    candidate: {
      position: item.position,
      supplyId: link.supplyId,
      supplyName: link.supplyName,
      quantity: calculateLotQuantity(item.quantity, baseQuantity),
      countUnit: link.countUnit,
    },
  };
}

function candidateEntries<T extends UnpricedStockItem>(
  items: readonly T[],
  outsidePositions: readonly number[],
  links: readonly InvoiceSupplyLink[],
): CandidateEntry<T>[] {
  const outside = new Set(outsidePositions);
  const linksByCode = new Map(links.map((l) => [l.code, l]));
  return items.flatMap((item) => {
    const entry = candidateEntry(item, outside, linksByCode);
    return entry ? [entry] : [];
  });
}

/**
 * Filtra os itens da nota que são da lanchonete e ligados a insumo que controla estoque.
 *
 * @example buildStockCandidates(items, [3], links)
 */
export function buildStockCandidates(
  items: readonly UnpricedStockItem[],
  outsidePositions: readonly number[],
  links: readonly InvoiceSupplyLink[],
): InvoiceStockCandidate[] {
  return candidateEntries(items, outsidePositions, links).map(
    (entry) => entry.candidate,
  );
}

function plannedLot(
  choice: InvoiceStockChoice,
  found: CandidateEntry<StockInvoiceItem> | undefined,
): PlannedInvoiceStockLot {
  if (!found) {
    throw new BadRequestException(
      `Posição ${choice.position} não é candidata à entrada no estoque: esperado item da lanchonete ligado a insumo que controla estoque`,
    );
  }
  return {
    position: choice.position,
    supplyId: found.link.supplyId,
    quantity: found.candidate.quantity,
    expiresOn: choice.expiresOn,
    unitCost: paidUnitCost(found.item.paidUnitPrice, found.baseQuantity),
  };
}

/**
 * Valida as posições escolhidas em `invoiceStock` e calcula quantidade e custo de cada lote.
 *
 * @example planExpenseInvoiceStock(items, [], links, [{ position: 2, expiresOn: '2026-12-20' }])
 */
export function planExpenseInvoiceStock(
  items: readonly StockInvoiceItem[],
  outsidePositions: readonly number[],
  links: readonly InvoiceSupplyLink[],
  choices: readonly InvoiceStockChoice[],
): PlannedInvoiceStockLot[] {
  const candidates = new Map(
    candidateEntries(items, outsidePositions, links).map((entry) => [
      entry.item.position,
      entry,
    ]),
  );
  return choices.map((choice) =>
    plannedLot(choice, candidates.get(choice.position)),
  );
}
