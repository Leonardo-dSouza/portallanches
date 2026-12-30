import { ChevronRight } from 'lucide-react';
import { centsToMoney, formatMoney } from '../api/money';
import type { DraftLine } from './order-lines';
import { draftTotals, type FormDiscount } from './order-discount-totals';

interface ComandaBarProps {
  /** Linhas atuais da comanda (principais, sem adicionais). */
  lines: DraftLine[];
  /** O desconto do pedido em edição, para o total bater com o do PC. */
  discount?: FormDiscount;
  /** Callback para abrir a tela FECHAR. */
  onOpenClose(): void;
}

/** Soma as quantidades de todas as linhas principais (sem adicionais). */
function totalItems(lines: DraftLine[]): number {
  return lines.reduce((sum, line) => sum + line.quantity, 0);
}

function comandaSummary({ lines, discount }: ComandaBarProps, count: number) {
  // Sem a taxa: ela só entra na tela FECHAR.
  const values = { type: 'COUNTER', fee: '', discount } as const;
  const { totalCents } = draftTotals(values, lines);
  return {
    totalText: formatMoney(centsToMoney(totalCents)),
    itemLabel: count === 1 ? '1 item' : `${count} itens`,
  };
}

/**
 * Barra fixa acima da navegação do celular (2026-11-05): mostra a quantidade de itens e o
 * total do pedido, com seta para abrir a tela de fechamento. Só aparece na tela MONTAR
 * quando há itens na comanda.
 */
export function ComandaBar(props: ComandaBarProps) {
  const { lines, onOpenClose } = props;
  const count = totalItems(lines);
  if (count === 0) return null;
  const { totalText, itemLabel } = comandaSummary(props, count);

  return (
    <button
      type="button"
      className="comanda-bar"
      onClick={onOpenClose}
      aria-label={`Comanda: ${itemLabel} · ${totalText}. Abrir fechamento.`}
    >
      <span className="comanda-bar-summary">
        <span className="comanda-bar-count">Comanda ({itemLabel})</span>
        <span className="comanda-bar-total">· {totalText}</span>
      </span>
      <ChevronRight aria-hidden className="comanda-bar-arrow" />
    </button>
  );
}
