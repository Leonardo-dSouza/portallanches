import type { Money } from '../api/types';
import { formatMoney } from '../api/money';
import { Figure } from './PaymentFigures';

interface DiscountsFigureProps {
  /** Ausente na API de antes. */
  discounts?: { count: number; total: Money };
}

/**
 * Quanto foi dado de desconto, preço de custo e brinde, já fora do faturamento (card 23,
 * 2026-12-30): explica por que as vendas somam menos que o preço cheio. Sem nenhum, não aparece.
 *
 * @example <DiscountsFigure discounts={{ count: 2, total: '61.06' }} />
 */
export function DiscountsFigure({ discounts }: DiscountsFigureProps) {
  if (!discounts || discounts.count === 0) return null;
  return (
    <Figure
      label={`Descontos (${discounts.count})`}
      value={formatMoney(discounts.total)}
    />
  );
}
