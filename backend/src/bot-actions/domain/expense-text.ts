import type { ExpenseDetails } from './expense-draft.js';
import { brlCents, fullCents } from './expense-money.js';
import { toCents } from '../../common/money.js';

// O lugar e o desconto vão na descrição do gasto, em formato fixo, e não em colunas: aparecem na lista de Gastos e
// na Análise sem mudar tela nem tabela (decisão do usuário, 2026-12-28).

const SEPARATOR = ' · ';
const ITEM_MAX = 80;
const PLACE_MAX = 60;
const DISCOUNT_PART = /^desconto R\$/;

/** O separador dentro de um nome faria `placeOf` ler errado. */
const partOf = (text: string, max: number): string =>
  text.replaceAll('·', '-').slice(0, max).trim();

export const capitalized = (text: string): string =>
  text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Os itens como aparecem na descrição: o nome do insumo, ou o que a pessoa escreveu.
 *
 * @example itemText({ ...details, lines: [{ ...line, typed: 'conserto da chapa' }] }) // 'Conserto da chapa'
 */
export function itemText({ lines }: Pick<ExpenseDetails, 'lines'>): string {
  const names = lines.map(({ supply, typed }) => supply?.name ?? typed);
  return partOf(capitalized(names.join(', ')), ITEM_MAX);
}

/**
 * A descrição que fica no gasto.
 *
 * @example expenseDescription(details) // 'Gelo · Mercado Exemplo · desconto R$ 5,00 de R$ 35,00'
 */
export function expenseDescription(details: ExpenseDetails): string {
  const { place, discount } = details;
  const parts = [itemText(details)];
  if (place) parts.push(partOf(place, PLACE_MAX));
  if (discount)
    parts.push(
      `desconto ${brlCents(toCents(discount))} de ${brlCents(fullCents(details))}`,
    );
  return parts.join(SEPARATOR);
}

/**
 * O lugar de uma descrição nesse formato; nulo se ela não traz um.
 *
 * @example placeOf('Gelo · Mercado Exemplo') // 'Mercado Exemplo'
 */
export function placeOf(description: string | null): string | null {
  const place = description?.split(SEPARATOR).at(1)?.trim();
  return !place || DISCOUNT_PART.test(place) ? null : place.slice(0, PLACE_MAX);
}
