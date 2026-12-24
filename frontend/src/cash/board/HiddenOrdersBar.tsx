import type { HiddenOrders } from './hidden-orders';

interface HiddenOrdersBarProps {
  side: 'above' | 'below';
  hidden: HiddenOrders;
  /** Rola a coluna até os escondidos deste lado. */
  onReveal(): void;
}

const ordersText = (count: number): string =>
  count === 1 ? '1 pedido' : `${count} pedidos`;

function aboveText({ above, lateAbove }: HiddenOrders): string {
  const late = lateAbove === 1 ? '1 atrasado' : `${lateAbove} atrasados`;
  return `↑ ${ordersText(above)} acima${lateAbove > 0 ? `, ${late}` : ''}`;
}

/**
 * A faixa que diz quantos pedidos a rolagem escondeu; vermelha se há atrasado entre eles.
 *
 * @example <HiddenOrdersBar side="above" hidden={hidden} onReveal={scrollToTop} />
 */
export function HiddenOrdersBar({
  side,
  hidden,
  onReveal,
}: HiddenOrdersBarProps) {
  if (hidden[side] === 0) return null;
  const isAbove = side === 'above';
  return (
    <button
      type="button"
      className="board-hidden-bar"
      data-late={(isAbove && hidden.lateAbove > 0) || undefined}
      onClick={onReveal}
    >
      {isAbove ? aboveText(hidden) : `↓ mais ${ordersText(hidden.below)}`}
    </button>
  );
}
