import { useEffect, useState } from 'react';
import type { InvoiceItem, InvoiceView } from '../api/invoice-types';
import {
  centsToMoney,
  formatMoney,
  moneyToCents,
  typedMoney,
} from '../api/money';
import type { Money } from '../api/types';
import { checkItemDiscount } from './invoice-discount';
import type { InvoiceItemGroup } from './invoice-item-groups';
import {
  derivedBusinessDiscount,
  marksWithItemDiscounts,
  missingDiscountCents,
  savedItemDiscounts,
  savedOutsidePositions,
  spreadGroupDiscount,
  type ItemDiscount,
} from './outside-items';
import type { OutsideMarking } from './use-outside-toggle';

/** O campo "Desconto R$" de cada linha da nota em edição (2026-12-19). */
export interface ItemDiscountField {
  typedFor(group: InvoiceItemGroup): string;
  onType(group: InvoiceItemGroup, text: string): void;
  problemFor(group: InvoiceItemGroup): string | null;
}

export interface ItemDiscountsState extends ItemDiscountField {
  /** Os descontos valendo agora: os de quem marca (ou os gravados) com o digitado válido por cima. */
  itemDiscounts: ItemDiscount[];
  /** Centavos do desconto da nota que faltam digitar nos itens da lanchonete. */
  missingCents: number;
  sumProblem: string | null;
  /** Desconto da lanchonete: o gravado até mexer; depois, o calculado dos itens. */
  businessDiscount: Money;
}

/** Texto digitado de um grupo da tela, com as linhas da nota que ele junta. */
interface TypedEntry {
  group: InvoiceItemGroup;
  text: string;
}

type TypedEntries = Record<string, TypedEntry>;

/** As linhas da nota de um grupo, com o total de cada uma (para repartir o desconto). */
const linesOf = (items: readonly InvoiceItem[], group: InvoiceItemGroup) =>
  items
    .filter((item) => group.positions.includes(item.position))
    .map((item) => ({ position: item.position, total: item.total }));

/** Os descontos de base com o texto válido de cada grupo por cima, repartido pelas linhas. */
function withTypedEntries(
  items: readonly InvoiceItem[],
  base: readonly ItemDiscount[],
  entries: TypedEntries,
): ItemDiscount[] {
  let result = [...base];
  for (const { group, text } of Object.values(entries)) {
    const { parsed } = checkItemDiscount(text, group);
    if (parsed === null) continue;
    const spread = spreadGroupDiscount(linesOf(items, group), parsed).filter(
      (d) => moneyToCents(d.discount) > 0,
    );
    result = [
      ...result.filter((d) => !group.positions.includes(d.position)),
      ...spread,
    ];
  }
  return result.sort((a, b) => a.position - b.position);
}

/** O aviso de soma acima do desconto da nota, ou null. */
function sumProblemOf(discounts: readonly ItemDiscount[], note: Money) {
  const cents = discounts.reduce((sum, d) => sum + moneyToCents(d.discount), 0);
  if (cents <= moneyToCents(note)) return null;
  return `Soma dos descontos (${formatMoney(centsToMoney(cents))}) maior que o desconto da nota (${formatMoney(note)})`;
}

/** O primeiro aviso de campo dos textos digitados, ou null. */
const firstFieldProblem = (entries: TypedEntries): string | null =>
  Object.values(entries)
    .map(({ group, text }) => checkItemDiscount(text, group).problem)
    .find((problem) => problem !== null) ?? null;

/** Roda `onChanged` no render em que a lista de posições muda (o estado se ajusta antes de pintar). */
function usePositionsChanged(positions: number[], onChanged: () => void) {
  const key = positions.join(',');
  const [prevKey, setPrevKey] = useState(key);
  if (key === prevKey) return;
  setPrevKey(key);
  onChanged();
}

/** O aviso trava o "Fechar" e o "Salvar" de quem marca. */
function useReportProblem(
  problem: string | null,
  onProblemChange: OutsideMarking['onProblemChange'],
) {
  useEffect(() => {
    onProblemChange?.(problem);
  }, [problem, onProblemChange]);
}

/** Texto do campo de um grupo: o digitado ou, sem ele, a soma dos descontos das linhas. */
function typedTextOf(
  group: InvoiceItemGroup,
  entries: TypedEntries,
  discounts: readonly ItemDiscount[],
): string {
  const entry = entries[group.key];
  if (entry) return entry.text;
  const cents = discounts
    .filter((d) => group.positions.includes(d.position))
    .reduce((sum, d) => sum + moneyToCents(d.discount), 0);
  return cents === 0 ? '' : typedMoney(centsToMoney(cents));
}

/** O que vale agora: posições, descontos, o desconto da lanchonete e quanto falta digitar. */
function currentDiscounts(
  invoice: InvoiceView,
  marking: OutsideMarking | undefined,
  entries: TypedEntries,
) {
  const { items, discount } = invoice;
  const positions = marking?.positions ?? savedOutsidePositions(items);
  const base = marking?.itemDiscounts ?? savedItemDiscounts(items);
  const discounts = withTypedEntries(items, base, entries);
  // Nota gravada guarda o desconto da lanchonete até mexer (2026-12-19).
  const edited =
    Boolean(marking?.itemDiscounts) || Object.keys(entries).length > 0;
  const stored = edited ? null : invoice.businessDiscount;
  const businessDiscount =
    stored ?? derivedBusinessDiscount(items, positions, discounts, discount);
  const missingCents = missingDiscountCents(
    items,
    positions,
    discounts,
    discount,
  );
  return { positions, base, discounts, businessDiscount, missingCents };
}

/** Texto e aviso do campo de cada grupo. */
function fieldTexts(
  entries: TypedEntries,
  discounts: readonly ItemDiscount[],
): Pick<ItemDiscountField, 'typedFor' | 'problemFor'> {
  return {
    typedFor: (group) => typedTextOf(group, entries, discounts),
    problemFor: (group) => {
      const entry = entries[group.key];
      return entry ? checkItemDiscount(entry.text, group).problem : null;
    },
  };
}

/**
 * Os campos "Desconto R$" da nota em edição (pedido do usuário, 2026-12-19): o caixa digita o
 * desconto de cada item do cupom impresso; cada mudança válida vai a quem marca, com o desconto
 * da lanchonete calculado. Soma acima do desconto da nota trava quem marca.
 *
 * @example const discounts = useItemDiscounts(invoice, marking);
 */
export function useItemDiscounts(
  invoice: InvoiceView,
  marking: OutsideMarking | undefined,
): ItemDiscountsState {
  const [entries, setEntries] = useState<TypedEntries>({});
  const now = currentDiscounts(invoice, marking, entries);
  usePositionsChanged(now.positions, () => setEntries({}));
  const sumProblem = sumProblemOf(now.discounts, invoice.discount);
  const problem = firstFieldProblem(entries) ?? sumProblem;
  useReportProblem(problem, marking?.onProblemChange);
  const onType = (group: InvoiceItemGroup, text: string) => {
    const next = { ...entries, [group.key]: { group, text } };
    setEntries(next);
    sendTyped(invoice, marking, now, next);
  };
  const { businessDiscount, discounts, missingCents } = now;
  const texts = fieldTexts(entries, discounts);
  const totals = { businessDiscount, missingCents, sumProblem };
  return { ...totals, itemDiscounts: discounts, onType, ...texts };
}

/** Manda a quem marca os descontos com o texto novo, só se nenhum campo e a soma estão certos. */
function sendTyped(
  invoice: InvoiceView,
  marking: OutsideMarking | undefined,
  now: { positions: number[]; base: readonly ItemDiscount[] },
  entries: TypedEntries,
) {
  const discounts = withTypedEntries(invoice.items, now.base, entries);
  if (!marking || firstFieldProblem(entries) !== null) return;
  if (sumProblemOf(discounts, invoice.discount) !== null) return;
  marking.onChange(marksWithItemDiscounts(invoice, now.positions, discounts));
}
