import type { OrderType } from '../../api/types';
import {
  DeviceMobileIcon,
  MopedIcon,
  StorefrontIcon,
  type AppIcon,
} from '../../components/phosphor-icons';
import { ORDER_TYPE_LABEL } from '../order-type-label';

const KIND_ICON: Readonly<Record<OrderType, AppIcon>> = {
  COUNTER: StorefrontIcon,
  DELIVERY: MopedIcon,
  IFOOD: DeviceMobileIcon,
};

/**
 * O tipo do pedido com ícone, onde a coluna mistura tipos (iFood no balcão, e A receber).
 *
 * @example <KindTag type="IFOOD" />
 */
export function KindTag({ type }: { type: OrderType }) {
  const Icon = KIND_ICON[type];
  return (
    <span className="board-kind" data-kind={type}>
      <Icon aria-hidden />
      {ORDER_TYPE_LABEL[type]}
    </span>
  );
}
