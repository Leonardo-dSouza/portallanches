import { formatQuantity } from '../api/quantity';
import type { Supply } from '../api/types';
import { findActiveSupply, type ExpenseItemDraft } from './expense-form-values';

/**
 * Troca os campos de uma linha dos itens do gasto, sem mexer nas outras.
 *
 * @example updateAt(items, 1, { amount: '33,00' })
 */
export function updateAt(
  items: ExpenseItemDraft[],
  index: number,
  patch: Partial<ExpenseItemDraft>,
): ExpenseItemDraft[] {
  return items.map((item, idx) =>
    idx === index ? { ...item, ...patch } : item,
  );
}

/**
 * "+ outra validade": copia o insumo e a embalagem logo abaixo, com quantidade, validade e
 * valor vazios.
 *
 * @example duplicateAt(items, 0)
 */
export function duplicateAt(
  items: ExpenseItemDraft[],
  index: number,
): ExpenseItemDraft[] {
  const copy: ExpenseItemDraft = {
    ...items[index],
    typedAmount: '',
    expiresOn: '',
    amount: '',
    lockedStock: false,
  };
  return [...items.slice(0, index + 1), copy, ...items.slice(index + 1)];
}

/** @example removeAt(items, 2) */
export function removeAt(
  items: ExpenseItemDraft[],
  index: number,
): ExpenseItemDraft[] {
  return items.filter((_, idx) => idx !== index);
}

/**
 * O "em" da linha: a unidade base (valor '') e cada embalagem com quanto ela tem.
 *
 * @example packageOptionsOf(coca) // [{ value: '', label: 'un' }, { value: 'fardo', label: 'fardo (6 un)' }]
 */
export function packageOptionsOf(supply: Supply | undefined) {
  const unit = supply?.countUnit ?? 'un';
  if (!supply) return [{ value: '', label: unit }];
  return [
    { value: '', label: unit },
    ...supply.packages.map((pack) => ({
      value: pack.name,
      label: `${pack.name} (${formatQuantity(pack.quantity)} ${unit})`,
    })),
  ];
}

/**
 * O insumo da linha: pelo id gravado ou, digitando, pelo nome.
 *
 * @example supplyOfRow(row, activeSupplies)?.deductOnSale
 */
export function supplyOfRow(
  row: ExpenseItemDraft,
  supplies: readonly Supply[],
): Supply | undefined {
  const byId =
    row.supplyId !== null
      ? supplies.find((s) => s.id === row.supplyId)
      : undefined;
  return byId ?? findActiveSupply(supplies, row.supplyQuery);
}

/** Insumo que não baixa na venda não tem validade nem estoque; o recém-achado segue o padrão. */
function stockPatchOf(
  matched: Supply | undefined,
  row: ExpenseItemDraft,
  isLive: boolean,
): Partial<ExpenseItemDraft> {
  if (!matched) return {};
  if (!matched.deductOnSale) return { expiresOn: '', enterStock: false };
  return row.supplyId === null ? { enterStock: isLive } : {};
}

/**
 * Digitar no Insumo: acha o insumo ativo pelo nome; a embalagem só fica se o novo insumo a tiver.
 *
 * @example onPatch(supplyChangePatch(row, supplies, 'Coca Cola 2L', true))
 */
export function supplyChangePatch(
  row: ExpenseItemDraft,
  supplies: readonly Supply[],
  typed: string,
  isLive: boolean,
): Partial<ExpenseItemDraft> {
  const matched = findActiveSupply(supplies, typed);
  const keepPack = matched?.packages.some((p) => p.name === row.packageName);
  return {
    supplyQuery: typed,
    supplyId: matched?.id ?? null,
    packageName: keepPack ? row.packageName : '',
    ...stockPatchOf(matched, row, isLive),
  };
}
