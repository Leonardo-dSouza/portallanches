// Entrada da nota no estoque ao salvar o gasto (decisão de 2026-12-02). Saiu do ExpenseService em
// 2026-12-13 para o serviço ficar abaixo de 500 linhas; recebe o repositório por parâmetro.
import { BadRequestException, ConflictException } from '@nestjs/common';
import {
  planExpenseInvoiceStock,
  type InvoiceStockChoice,
  type InvoiceSupplyLink,
  type PlannedInvoiceStockLot,
  type StockInvoiceItem,
} from '../purchases/invoice-stock-entry.js';
import type {
  AttachedInvoice,
  ExpenseInvoiceChange,
  ExpenseRecord,
  ExpenseRepository,
  InvoiceStockTargetData,
} from './expense-repository.js';
import { outsidePositionsOf } from './outside-items.js';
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
 * Lotes da nota de um gasto novo; escolher itens sem nota é 400.
 *
 * @example await planNewInvoiceStock(repo, attached, [{ position: 2, expiresOn: null }])
 */
export async function planNewInvoiceStock(
  expenses: InvoiceStockLookup,
  invoice: AttachedInvoice | null,
  choices: InvoiceStockChoice[],
): Promise<PlannedInvoiceStockLot[]> {
  if (choices.length === 0) return [];
  if (!invoice) throw withoutInvoice();
  return planInvoiceLots(
    expenses,
    cnpjRootOf(invoice.invoice.issuerCnpj),
    invoice.invoice.items,
    invoice.outsidePositions,
    choices,
  );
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
  return planInvoiceLots(
    expenses,
    target.cnpjRoot,
    target.items,
    outsidePositions ?? outsidePositionsOf(target.items),
    choices,
  );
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

async function planInvoiceLots(
  expenses: InvoiceStockLookup,
  cnpjRoot: string,
  items: readonly StockInvoiceItem[],
  outsidePositions: readonly number[],
  choices: readonly InvoiceStockChoice[],
): Promise<PlannedInvoiceStockLot[]> {
  const links = await findStockLinksOf(expenses, cnpjRoot, items);
  return planExpenseInvoiceStock(items, outsidePositions, links, choices);
}
