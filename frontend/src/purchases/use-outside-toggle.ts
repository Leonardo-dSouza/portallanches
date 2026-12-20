import { useState } from 'react';
import type { InvoiceItem } from '../api/invoice-types';
import type { Money } from '../api/types';
import {
  marksWithItemDiscounts,
  toggledPositions,
  type ItemDiscount,
  type OutsideMarks,
} from './outside-items';

/** Marcar os itens fora da lanchonete (2026-10-25): no Caixa, com o gasto, e em Compras. */
export interface OutsideMarking {
  /** Posições de fora agora; null = as gravadas na nota (antes de mexer). */
  positions: number[] | null;
  /** Descontos digitados dos itens agora (2026-12-19); null = os gravados (antes de mexer). */
  itemDiscounts: ItemDiscount[] | null;
  onChange(marks: OutsideMarks): void;
  onProblemChange?(problem: string | null): void;
}

export interface OutsideToggle {
  problem: string | null;
  /** undefined = nota só para ler (sem a caixinha). `group`: as linhas da nota daquela linha. */
  onToggle?(group: number[]): void;
}

/** Desconto e "a pagar" da nota inteira. */
export interface InvoiceMoney {
  discount: Money;
  amountDue: Money;
}

const WHOLE_INVOICE_OUTSIDE =
  'A nota inteira não pode ficar fora da lanchonete: tire a nota do gasto ou deixe um item.';

/**
 * As marcas com a nova lista de fora (2026-12-19): o item que vai para fora perde o desconto
 * digitado (o campo some; desmarcar volta vazio) e o desconto da lanchonete é refeito.
 */
function marksAfterToggle(
  items: InvoiceItem[],
  next: number[],
  money: InvoiceMoney,
  itemDiscounts: readonly ItemDiscount[],
): OutsideMarks {
  const kept = itemDiscounts.filter((d) => !next.includes(d.position));
  return marksWithItemDiscounts({ items, ...money }, next, kept);
}

/**
 * A caixinha de cada item: troca a marca e avisa quem marca. A nota inteira de fora não é gasto
 * da lanchonete (a API também recusa): fica o aviso e a marca não muda.
 *
 * @example const toggle = useOutsideToggle(invoice.items, [9], marking, invoice, discounts);
 */
export function useOutsideToggle(
  items: InvoiceItem[],
  positions: number[],
  marking: OutsideMarking | undefined,
  money: InvoiceMoney,
  itemDiscounts: readonly ItemDiscount[],
): OutsideToggle {
  const [problem, setProblem] = useState<string | null>(null);
  if (!marking) return { problem: null };
  const onToggle = (group: number[]) => {
    const next = toggledPositions(positions, group);
    if (next.length >= items.length) return setProblem(WHOLE_INVOICE_OUTSIDE);
    setProblem(null);
    marking.onChange(marksAfterToggle(items, next, money, itemDiscounts));
  };
  return { problem, onToggle };
}
