import { BadRequestException, ConflictException } from '@nestjs/common';
import { seesCosts } from '../auth/cost-visibility.js';
import type { SessionUser } from '../auth/session-user.js';
import { multiplyQuantities, toMilli } from '../common/quantity.js';
import {
  snapshotOfExpense,
  summarizeExpenseItems,
  type ExpenseEventInput,
  type ExpenseInvoiceSnapshot,
  type ExpenseSnapshot,
} from './expense-events.js';
import type { InvoiceSource } from './expense-input.js';
import type { ExpenseItemInput } from './expense-items-input.js';
import type {
  AttachedInvoice,
  ExpenseData,
  ExpenseInvoiceChange,
  ExpenseItemRecord,
  ExpenseRecord,
  ExpenseSupply,
  ResolvedExpenseItem,
} from './expense-repository.js';
import {
  assertNoInvoiceDiscount,
  assertNoInvoiceMarks,
  assertOutsidePositions,
  outsideGrossCentsOf,
  outsidePositionsOf,
  resolveBusinessDiscount,
} from './outside-items.js';

function assertControlsStock(supply: ExpenseSupply): void {
  if (supply.deductOnSale) return;
  throw new BadRequestException(
    `Insumo "${supply.name}" não controla estoque: esperado insumo com controla estoque ligado para entrar no estoque`,
  );
}

export function convertExpenseItem(
  input: ExpenseItemInput,
  supply: ExpenseSupply,
  position: number,
  user: SessionUser,
  alreadyEntered = false,
): ResolvedExpenseItem {
  if (input.enterStock && !alreadyEntered) assertControlsStock(supply);
  const quantity = convertItemQuantity(input, supply);
  return {
    position,
    supplyId: supply.id,
    supplyName: supply.name,
    countUnit: supply.countUnit,
    typedAmount: input.typedAmount,
    packageName: input.packageName,
    quantity,
    amount: seesCosts(user) ? input.amount : null,
    expiresOn: input.expiresOn,
    enterStock: input.enterStock,
  };
}

function convertItemQuantity(
  input: ExpenseItemInput,
  supply: ExpenseSupply,
): string {
  if (input.packageName === null) return input.typedAmount;
  const pack = supply.packages.find((p) => p.name === input.packageName);
  if (!pack)
    throw new BadRequestException(
      `Embalagem "${input.packageName}" não existe no insumo "${supply.name}" (${supply.id}): esperado uma de ${JSON.stringify(supply.packages.map((p) => p.name))}`,
    );
  const quantity = multiplyQuantities(input.typedAmount, pack.quantity);
  if (quantity !== null) return quantity;
  throw new BadRequestException(
    `Quantidade ${input.typedAmount} × ${pack.quantity} passa de 3 casas decimais: esperado resultado com até 3 casas`,
  );
}

/**
 * O caixa não manda valor de linha: na edição dele, a linha igual (posição, insumo e quantidade)
 * fica com o valor gravado, para não perder o que o admin acertou ("Preço a conferir").
 * O admin manda os valores; com um item só, o valor segue o total do gasto.
 *
 * @example keepPreviousAmounts([linha48Paes], [{ ...linha48Paes, amount: '72.00' }], CAIXA)[0].amount // '72.00'
 */
export function keepPreviousAmounts(
  items: ResolvedExpenseItem[],
  previous: readonly ExpenseItemRecord[],
  user: SessionUser,
): ResolvedExpenseItem[] {
  if (seesCosts(user) || items.length === 1) return items;
  return items.map((item) => {
    const same = previous.find(
      (old) =>
        old.position === item.position &&
        old.supplyId === item.supplyId &&
        toMilli(old.quantity) === toMilli(item.quantity),
    );
    return same ? { ...item, amount: same.amount } : item;
  });
}

/** Insumos e estado das linhas que a conversão consulta. */
export interface ExpenseItemsContext {
  supplies: Map<number, ExpenseSupply>;
  /** Linha a linha: a linha já entrou no estoque (fica como estava). */
  entered: boolean[];
  previous: readonly ExpenseItemRecord[];
}

/**
 * Converte as linhas digitadas (posição a partir de 1) e mantém o valor das antigas para quem não
 * vê custo.
 *
 * @example convertExpenseItems(inputs, { supplies, entered: [false], previous: [] }, user)
 */
export function convertExpenseItems(
  inputs: readonly ExpenseItemInput[],
  context: ExpenseItemsContext,
  user: SessionUser,
): ResolvedExpenseItem[] {
  const converted = inputs.map((item, idx) =>
    convertExpenseItem(
      item,
      context.supplies.get(item.supplyId)!,
      idx + 1,
      user,
      context.entered[idx],
    ),
  );
  return keepPreviousAmounts(converted, context.previous, user);
}

/**
 * Gasto com nota não leva itens digitados. Na edição sem `items`, valem os itens salvos: prender
 * a nota num gasto com itens exige mandar `items: []` (revisão de 2026-12-02: ficavam os dois).
 *
 * @example assertNoItemsWithInvoice(input.items ?? existing.items, existing, change)
 */
export function assertNoItemsWithInvoice(
  items: readonly unknown[],
  existing: ExpenseRecord,
  change: ExpenseInvoiceChange,
): void {
  if (items.length === 0) return;
  const keepsInvoice = change.kind === 'keep' && existing.invoice !== null;
  if (change.kind === 'attach' || keepsInvoice) {
    throw new BadRequestException(
      'Gasto com nota não leva itens digitados: esperado um dos dois',
    );
  }
}

/**
 * A nota que já entrou no estoque fica no gasto. Tirar ou trocar soltava os lotes (o
 * `invoice_item_id` vira null), o cancelamento não os estornava e a nota podia entrar de novo
 * (revisão de 2026-12-02).
 *
 * @example assertEnteredInvoiceKept(existing, { kind: 'remove' }) // 409 se a nota entrou
 */
export function assertEnteredInvoiceKept(
  existing: ExpenseRecord,
  change: ExpenseInvoiceChange,
): void {
  if (change.kind === 'keep' || !existing.invoice?.stockEnteredAt) return;
  throw new ConflictException(
    `Nota do gasto #${existing.id} já entrou no estoque: esperado manter a nota (para desfazer, cancele o gasto ou ajuste no Estoque)`,
  );
}

/**
 * Item que já entrou no estoque e volta igual na edição (mesma posição e insumo): não se
 * confere de novo se o insumo está ativo ou controla estoque. Desativar o insumo depois
 * travava a edição do gasto, até para conferir o preço (achado 7 da revisão de 2026-12-02).
 *
 * @example isAlreadyEntered(input, 1, existing.items) // true se a linha 1 entrou com o mesmo insumo
 */
export function isAlreadyEntered(
  input: ExpenseItemInput,
  position: number,
  previous: readonly ExpenseItemRecord[],
): boolean {
  if (!input.enterStock) return false;
  return previous.some(
    (old) =>
      old.enterStock &&
      old.position === position &&
      old.supplyId === input.supplyId,
  );
}

export function assertEnteredItemsUnchanged(
  existingItems: ExpenseItemRecord[],
  nextItems: ResolvedExpenseItem[],
): void {
  const nextByPos = new Map(nextItems.map((i) => [i.position, i]));
  for (const old of existingItems) {
    if (!old.enterStock) continue;
    const next = nextByPos.get(old.position);
    const unchanged =
      next &&
      next.enterStock &&
      next.supplyId === old.supplyId &&
      toMilli(next.quantity) === toMilli(old.quantity);
    if (!unchanged) {
      throw new ConflictException(
        `Item "${old.supplyName}" já entrou no estoque: cancele o gasto ou ajuste no Estoque`,
      );
    }
  }
}

/** Com o HTML salvo, o arquivo tem de ser o da nota da prévia (`code`). */
export function sourceOf(
  code: string,
  page: string | undefined,
): InvoiceSource {
  if (page === undefined) return { kind: 'code', code };
  return { kind: 'page', html: page, expectedCode: code };
}

function keptBusinessDiscount(
  existing: ExpenseRecord,
  effectivePositions: number[],
  businessDiscount?: string,
): string | undefined {
  if (businessDiscount === undefined) return undefined;
  const outsideGrossCents = existing.invoiceItems
    ? outsideGrossCentsOf(existing.invoiceItems, effectivePositions)
    : undefined;
  return resolveBusinessDiscount(
    effectivePositions,
    businessDiscount,
    existing.invoiceDiscount ?? '0.00',
    outsideGrossCents,
  );
}

/** Gasto sem nota mantido sem nota: marcas e desconto da lanchonete são erro do pedido. */
function keepWithoutInvoice(
  outsidePositions: number[] | undefined,
  businessDiscount: string | undefined,
): ExpenseInvoiceChange {
  assertNoInvoiceMarks(outsidePositions);
  assertNoInvoiceDiscount(businessDiscount);
  return { kind: 'keep' };
}

/** Nota mantida: a lista nova troca as marcas (conferida pelos itens da nota); sem lista, ficam. */
export function keptInvoice(
  existing: ExpenseRecord,
  outsidePositions: number[] | undefined,
  businessDiscount?: string,
): ExpenseInvoiceChange {
  if (outsidePositions === undefined && businessDiscount === undefined)
    return { kind: 'keep' };
  if (!existing.invoice)
    return keepWithoutInvoice(outsidePositions, businessDiscount);
  if (outsidePositions !== undefined)
    assertOutsidePositions(outsidePositions, existing.invoice.itemCount);
  const effectivePositions =
    outsidePositions ?? outsidePositionsOf(existing.invoiceItems ?? []);
  const discount = keptBusinessDiscount(
    existing,
    effectivePositions,
    businessDiscount,
  );
  return {
    kind: 'keep',
    ...(outsidePositions !== undefined ? { outsidePositions } : {}),
    ...(discount !== undefined ? { businessDiscount: discount } : {}),
  };
}

function createdSnapshot(
  data: ExpenseData,
  invoice: AttachedInvoice | null,
  resolvedItems: ResolvedExpenseItem[],
): ExpenseSnapshot {
  const items = summarizeExpenseItems(resolvedItems);
  return {
    amount: data.amount,
    expenseTypeId: data.expenseTypeId,
    description: data.description,
    invoice: invoice
      ? {
          vendorName: invoice.invoice.issuerName,
          outsideCount: invoice.outsidePositions.length,
        }
      : null,
    paymentLabel: invoice?.invoice.paymentLabel ?? null,
    ...(items ? { items } : {}),
  };
}

function afterSnapshot(
  data: ExpenseData,
  existing: ExpenseRecord,
  change: ExpenseInvoiceChange,
  resolvedItems: ResolvedExpenseItem[],
): ExpenseSnapshot {
  const items = summarizeExpenseItems(resolvedItems);
  return {
    amount: data.amount,
    expenseTypeId: data.expenseTypeId,
    description: data.description,
    invoice: invoiceAfter(existing, change),
    paymentLabel: paymentLabelAfter(existing, change),
    ...(items ? { items } : {}),
  };
}

function invoiceAfter(
  existing: ExpenseRecord,
  change: ExpenseInvoiceChange,
): ExpenseInvoiceSnapshot | null {
  if (change.kind === 'remove') return null;
  if (change.kind === 'attach') {
    return {
      vendorName: change.invoice.issuerName,
      outsideCount: change.outsidePositions.length,
    };
  }
  if (!existing.invoice) return null;
  return {
    vendorName: existing.invoice.vendorName,
    outsideCount:
      change.outsidePositions?.length ?? existing.invoice.outsideItemCount,
  };
}

function paymentLabelAfter(
  existing: ExpenseRecord,
  change: ExpenseInvoiceChange,
): string | null {
  if (change.kind === 'remove') return null;
  if (change.kind === 'attach') return change.invoice.paymentLabel ?? null;
  return existing.invoice?.paymentLabel ?? null;
}

/**
 * Evento de criação do gasto, com o retrato do que foi lançado.
 *
 * @example createdEvent(user, data, null, []) // { userId: 1, details: { kind: 'CREATED', … } }
 */
export function createdEvent(
  user: SessionUser,
  data: ExpenseData,
  invoice: AttachedInvoice | null,
  items: ResolvedExpenseItem[],
): ExpenseEventInput {
  return {
    userId: user.id,
    details: {
      kind: 'CREATED',
      expense: createdSnapshot(data, invoice, items),
    },
  };
}

/**
 * Evento de edição do gasto, com o antes e o depois.
 *
 * @example editedEvent(user, existing, data, { kind: 'keep' }, existing.items)
 */
export function editedEvent(
  user: SessionUser,
  existing: ExpenseRecord,
  data: ExpenseData,
  change: ExpenseInvoiceChange,
  items: ResolvedExpenseItem[],
): ExpenseEventInput {
  return {
    userId: user.id,
    details: {
      kind: 'EDITED',
      before: snapshotOfExpense(existing),
      after: afterSnapshot(data, existing, change, items),
    },
  };
}
