import { useEffect, useState } from 'react';
import type { InvoiceView } from '../api/invoice-types';
import { moneyToCents, typedMoney } from '../api/money';
import {
  checkBusinessDiscount,
  marksWithDiscount,
  resetBusinessDiscount,
  shownBusinessDiscount,
} from './invoice-discount';
import type { OutsideMarking } from './use-outside-toggle';

export interface DiscountFieldState {
  showDiscountField: boolean;
  typedDiscount: string;
  problem: string | null;
  businessDiscount: string;
  onDiscountChange(typed: string): void;
}

/** Roda `onChanged` no render em que a lista de posições muda (o estado se ajusta antes de pintar). */
function usePositionsChanged(positions: number[], onChanged: () => void) {
  const key = positions.join(',');
  const [prevKey, setPrevKey] = useState(key);
  if (key === prevKey) return;
  setPrevKey(key);
  onChanged();
}

/** O aviso do campo trava o "Fechar" de quem marca. */
function useReportProblem(
  problem: string | null,
  onProblemChange: OutsideMarking['onProblemChange'],
) {
  useEffect(() => {
    onProblemChange?.(problem);
  }, [problem, onProblemChange]);
}

/** O texto do campo e o aviso; os dois voltam ao começo quando as marcas mudam. */
function useDiscountText(
  invoice: InvoiceView,
  positions: number[],
  marking?: OutsideMarking,
) {
  const marked = marking?.businessDiscount;
  const initial = marked ?? invoice.businessDiscount ?? invoice.discount;
  const [typed, setTyped] = useState(() => typedMoney(initial));
  const [problem, setProblem] = useState<string | null>(null);
  usePositionsChanged(positions, () => {
    setTyped(typedMoney(resetBusinessDiscount(invoice, positions, marked)));
    setProblem(null);
  });
  useReportProblem(problem, marking?.onProblemChange);
  return { typed, setTyped, problem, setProblem };
}

/**
 * Controla o campo "Quanto do desconto é da lanchonete" (pedido do usuário, 2026-11-08):
 * só aparece com desconto > 0 e ao menos um item marcado; preenchido com o desconto total.
 *
 * @example const discount = useInvoiceDiscount(invoice, positions, marking);
 */
export function useInvoiceDiscount(
  invoice: InvoiceView,
  positions: number[],
  marking?: OutsideMarking,
): DiscountFieldState {
  const text = useDiscountText(invoice, positions, marking);
  const onDiscountChange = (typed: string) => {
    text.setTyped(typed);
    const checked = checkBusinessDiscount(typed, invoice, positions);
    text.setProblem(checked.problem);
    if (checked.parsed === null) return;
    marking?.onChange(marksWithDiscount(invoice, positions, checked.parsed));
  };
  const hasDiscount = moneyToCents(invoice.discount) > 0;
  const marked = marking?.businessDiscount;
  return {
    showDiscountField: Boolean(marking && hasDiscount && positions.length > 0),
    typedDiscount: text.typed,
    problem: text.problem,
    businessDiscount: shownBusinessDiscount(invoice, positions, marked),
    onDiscountChange,
  };
}
