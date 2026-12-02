import { BadRequestException, ConflictException } from '@nestjs/common';
import { seesCosts } from '../auth/cost-visibility.js';
import type { SessionUser } from '../auth/session-user.js';
import { multiplyQuantities, toMilli } from '../common/quantity.js';
import {
  summarizeExpenseItems,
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
  resolveBusinessDiscount,
} from './outside-items.js';

export function convertExpenseItem(
  input: ExpenseItemInput,
  supply: ExpenseSupply,
  position: number,
  user: SessionUser,
): ResolvedExpenseItem {
  if (input.enterStock && !supply.deductOnSale) {
    throw new BadRequestException(
      `Insumo "${supply.name}" não controla estoque: esperado insumo com controla estoque ligado para entrar no estoque`,
    );
  }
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

export function assertNoItemsWithInvoice(
  items: ExpenseItemInput[],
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

/** Nota mantida: a lista nova troca as marcas (conferida pelos itens da nota); sem lista, ficam. */
export function keptInvoice(
  existing: ExpenseRecord,
  outsidePositions: number[] | undefined,
  businessDiscount?: string,
): ExpenseInvoiceChange {
  if (outsidePositions === undefined && businessDiscount === undefined)
    return { kind: 'keep' };
  if (!existing.invoice) {
    assertNoInvoiceMarks(outsidePositions);
    assertNoInvoiceDiscount(businessDiscount);
    return { kind: 'keep' };
  }
  if (outsidePositions !== undefined)
    assertOutsidePositions(outsidePositions, existing.invoice.itemCount);
  const effectivePositions =
    outsidePositions ??
    existing.invoiceItems
      ?.filter((item) => item.outsideBusiness)
      .map((item) => item.position) ??
    [];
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

export function createdSnapshot(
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

export function afterSnapshot(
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
