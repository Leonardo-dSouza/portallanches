import { normalizeSearch } from '../../assistant/domain/item-search.js';
import {
  fromMilli,
  multiplyQuantities,
  normalizeDecimal,
} from '../../common/quantity.js';
import type { ControlledSupply } from '../../expenses/expenses.api.js';
import type { DraftLine } from './expense-draft.js';
import { unitsOf } from './expense-questions.js';

const QUANTITY = /^(\d{1,7}(?:[.,]\d{1,3})?)\s*(.*)$/;
/** Como se escreve cada unidade de contagem do cadastro. */
const COUNT_UNITS: Readonly<Record<string, RegExp>> = {
  un: /^(?:un|unid|unidade|und)$/,
  kg: /^(?:kg|quilo|kilo)$/,
  L: /^(?:l|lt|litro)$/,
};
/** Medida mil vezes menor que a de contagem. */
const THOUSANDTHS: Readonly<Record<string, RegExp>> = {
  kg: /^(?:g|gr|grama)$/,
  L: /^ml$/,
};

type Counted = Pick<DraftLine, 'quantity' | 'packageName'>;

/** O que ficou por linha: a quantidade certa, ou por que ela não serve. */
export type QuantityReading = Counted | { problem: string };

/**
 * Lê "2 caixas" ou "24"; nulo se não começa por número.
 *
 * @example readQuantity('2 caixas') // { quantity: '2', packageName: 'caixas' }
 */
export function readQuantity(text: string): Counted | null {
  const match = QUANTITY.exec(text.trim());
  if (!match) return null;
  const quantity = normalizeDecimal(match[1].replace(',', '.'), 3);
  const unit = match[2].replace(/^de\s+/i, '').trim();
  return { quantity, packageName: unit || null };
}

function countedIn(
  quantity: string,
  unit: string | null,
  { countUnit, packages }: ControlledSupply,
): Counted | null {
  if (unit === null) return { quantity, packageName: null };
  const key = normalizeSearch(unit);
  const pack = packages.find(({ name }) => normalizeSearch(name) === key);
  if (pack) return { quantity, packageName: pack.name };
  if (COUNT_UNITS[countUnit]?.test(key)) return { quantity, packageName: null };
  const isSmaller = THOUSANDTHS[countUnit]?.test(key) && /^\d+$/.test(quantity);
  return isSmaller
    ? { quantity: fromMilli(Number(quantity)), packageName: null }
    : null;
}

/**
 * A quantidade com a embalagem como está no cadastro ("caixas" vira "Caixa").
 *
 * @example matchQuantity({ quantity: '2', packageName: 'caixas' }, supply) // { quantity: '2', packageName: 'Caixa' }
 */
export function matchQuantity(
  { quantity, packageName }: Counted,
  supply: ControlledSupply,
): QuantityReading {
  if (quantity === null || Number(quantity) === 0)
    return { problem: 'A quantidade precisa ser maior que zero.' };
  const counted = countedIn(quantity, packageName, supply);
  const units = unitsOf(supply);
  if (!counted)
    return {
      problem: `${supply.name} não tem a embalagem "${packageName}". Mande em ${units.join(' ou ')}, como 2 ${units[0]}.`,
    };
  if (enteredQuantity(counted, supply) === null)
    return { problem: 'A quantidade pode ter até 3 casas depois da vírgula.' };
  return counted;
}

/**
 * Quanto entra no estoque, na unidade de contagem; nulo se passar de 3 casas ou a embalagem não existir mais.
 *
 * @example enteredQuantity({ quantity: '2', packageName: 'Caixa' }, supply) // '12'
 */
export function enteredQuantity(
  { quantity, packageName }: Counted,
  { packages }: ControlledSupply,
): string | null {
  if (quantity === null || packageName === null) return quantity;
  const pack = packages.find(({ name }) => name === packageName);
  return pack ? multiplyQuantities(quantity, normalized(pack.quantity)) : null;
}

const normalized = (quantity: string): string =>
  normalizeDecimal(quantity, 3) ?? '0';
