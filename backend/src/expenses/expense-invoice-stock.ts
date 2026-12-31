// Entrada da nota no estoque ao salvar o gasto (decisão de 2026-12-02). Saiu do ExpenseService em
// 2026-12-13 para o serviço ficar abaixo de 500 linhas; recebe o repositório por parâmetro.
import { BadRequestException, ConflictException } from '@nestjs/common';
import {
  planExpenseInvoiceStock,
  withChosenLinks,
  type InvoiceStockChoice,
  type InvoiceSupplyLink,
  type PlannedInvoiceStockLot,
  type StockInvoiceItem,
} from '../purchases/invoice-stock-entry.js';
import { paidUnitPriceOf } from '../purchases/paid-price.js';
import type {
  AttachedInvoice,
  ExpenseInvoiceChange,
  ExpenseRecord,
  ExpenseRepository,
  InvoiceStockTargetData,
} from './expense-repository.js';
import { outsidePositionsOf, type ItemDiscount } from './outside-items.js';
import { cnpjRootOf } from './vendor-display.js';

/** O que estas funções leem do repositório de gastos. */
export type InvoiceStockLookup = Pick<
  ExpenseRepository,
  'findInvoiceStockData' | 'findInvoiceStockLinks'
>;

/** Troca pedida na edição: a nota, as marcas de fora (ausente = manter) e os itens escolhidos. */
export interface UpdatedInvoiceStockRequest {
  change: ExpenseInvoiceChange;
  outsidePositions: number[] | undefined;
  choices: InvoiceStockChoice[];
}

const withoutInvoice = (): BadRequestException =>
  new BadRequestException(
    'Campo "invoiceStock" inválido: esperado gasto com nota fiscal',
  );

/**
 * Ligações dos códigos dos itens da nota, sem repetir código na consulta.
 *
 * @example await findStockLinksOf(repo, '06057223', target.items)
 */
export function findStockLinksOf(
  expenses: InvoiceStockLookup,
  cnpjRoot: string,
  items: readonly StockInvoiceItem[],
): Promise<InvoiceSupplyLink[]> {
  const codes = [...new Set(items.map((i) => i.code))];
  return expenses.findInvoiceStockLinks(cnpjRoot, codes);
}

/**
 * Itens da nota com o unitário pago pelos descontos dados (posição fora da lista = sem desconto):
 * o lote entra pelo preço pago (2026-12-19).
 *
 * @example withPaidUnitPrices(items, [{ position: 2, discount: '2.16' }])
 */
export function withPaidUnitPrices<
  T extends Omit<StockInvoiceItem, 'paidUnitPrice'>,
>(
  items: readonly T[],
  discounts: readonly ItemDiscount[],
): (T & { paidUnitPrice: string })[] {
  const byPosition = new Map(discounts.map((d) => [d.position, d.discount]));
  return items.map((item) => ({
    ...item,
    paidUnitPrice: paidUnitPriceOf(
      item.unitPrice,
      item.quantity,
      byPosition.get(item.position) ?? '0.00',
    ),
  }));
}

/**
 * Lotes da nota de um gasto novo; escolher itens sem nota é 400. `chosenLinks`: as da conversa do bot, que só são
 * gravadas junto com o gasto.
 *
 * @example await planNewInvoiceStock(repo, attached, [{ position: 2, expiresOn: null }])
 */
export async function planNewInvoiceStock(
  expenses: InvoiceStockLookup,
  invoice: AttachedInvoice | null,
  choices: InvoiceStockChoice[],
  chosenLinks: readonly InvoiceSupplyLink[] = [],
): Promise<PlannedInvoiceStockLot[]> {
  if (choices.length === 0) return [];
  if (!invoice) throw withoutInvoice();
  const items = withPaidUnitPrices(
    invoice.invoice.items,
    invoice.itemDiscounts,
  );
  const cnpjRoot = cnpjRootOf(invoice.invoice.issuerCnpj);
  const stored = await findStockLinksOf(expenses, cnpjRoot, items);
  const links = withChosenLinks(stored, chosenLinks);
  const { outsidePositions } = invoice;
  return planExpenseInvoiceStock(items, outsidePositions, links, choices);
}

/**
 * Lotes da nota na edição: nota nova planeja como gasto novo; a mantida usa as marcas novas ou
 * as gravadas.
 *
 * @example await planUpdatedInvoiceStock(repo, existing, { change: { kind: 'keep' }, outsidePositions: undefined, choices })
 */
export async function planUpdatedInvoiceStock(
  expenses: InvoiceStockLookup,
  existing: ExpenseRecord,
  request: UpdatedInvoiceStockRequest,
): Promise<PlannedInvoiceStockLot[]> {
  const { change, outsidePositions, choices } = request;
  if (choices.length === 0) return [];
  if (change.kind === 'attach')
    return planNewInvoiceStock(expenses, change, choices);
  const target = await keptInvoiceStockTarget(expenses, existing, change);
  // Descontos digitados nesta mesma edição valem para o lote (ainda não estão gravados).
  const discounts = change.kind === 'keep' ? change.itemDiscounts : undefined;
  const { cnpjRoot } = target;
  const items = discounts
    ? withPaidUnitPrices(target.items, discounts)
    : target.items;
  const links = await findStockLinksOf(expenses, cnpjRoot, items);
  const outside = outsidePositions ?? outsidePositionsOf(items);
  return planExpenseInvoiceStock(items, outside, links, choices);
}

/** A nota mantida no gasto, ainda fora do estoque: 400 sem nota, 409 se já entrou. */
async function keptInvoiceStockTarget(
  expenses: InvoiceStockLookup,
  existing: ExpenseRecord,
  change: ExpenseInvoiceChange,
): Promise<InvoiceStockTargetData> {
  const target =
    change.kind === 'remove' || !existing.invoice
      ? null
      : await expenses.findInvoiceStockData(existing.id);
  if (!target) throw withoutInvoice();
  if (target.stockEnteredAt !== null) {
    throw new ConflictException(
      `Nota fiscal ${target.invoiceId} já foi lançada no estoque`,
    );
  }
  return target;
}
