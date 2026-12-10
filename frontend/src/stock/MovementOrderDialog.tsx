import { useEffect, useMemo, useState } from 'react';
import { useApi } from '../api/api-context';
import { createCashApi } from '../api/cash-api';
import { errorMessage } from '../api/error-message';
import type {
  DeliveryZone,
  Order,
  PaymentMethod,
  SaleMenuItem,
} from '../api/types';
import { OrderDetails } from '../cash/OrderDetails';
import type { CashDay } from '../cash/use-cash-day';
import { useNow } from '../cash/use-now';
import { useOrderActions } from '../cash/use-order-actions';
import { useReprint } from '../cash/use-reprint';
import { Dialog } from '../components/Dialog';
import { Skeleton } from '../components/Skeleton';
import { formatDayLabel } from '../history/date-keys';

interface LoadedOrderContext {
  order: Order;
  paymentMethods: PaymentMethod[];
  zones: DeliveryZone[];
  /** Cardápio de hoje: abre o combo no pop-up e no Reimprimir (2026-12-10), como no Caixa. */
  menu: SaleMenuItem[];
}

const READ_ONLY = () => undefined;

function buildReadOnlyDay(
  businessDate: string,
  loaded: LoadedOrderContext | null,
): CashDay {
  return {
    closing: { id: 0, businessDate, status: 'CLOSED', openingCash: null },
    paymentMethods: loaded?.paymentMethods ?? [],
    zones: loaded?.zones ?? [],
    expenseTypes: [],
    orders: [],
    expenses: [],
    menu: loaded?.menu ?? [],
    staffConsumptions: [],
    consumerNames: [],
    fiadoDebtors: [],
    fiadoSettled: [],
    fiadoDue: [],
  };
}

function useMovementOrder(orderId: number) {
  const api = useApi();
  const cash = useMemo(() => createCashApi(api), [api]);
  const [loaded, setLoaded] = useState<LoadedOrderContext | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      cash.getOrder(orderId),
      cash.listPaymentMethods(),
      cash.listDeliveryZones(),
      cash.listMenu(),
    ]).then(
      ([order, paymentMethods, zones, menu]) => {
        if (active) setLoaded({ order, paymentMethods, zones, menu });
      },
      (failure) => {
        if (active) setError(errorMessage(failure));
      },
    );
    return () => {
      active = false;
    };
  }, [cash, orderId]);

  return { cash, loaded, error };
}

interface MovementOrderDialogProps {
  orderId: number;
  businessDate: string;
  onClose(): void;
}

/**
 * Abre o detalhe do pedido (`OrderDetails`) a partir de uma movimentação de venda do Estoque.
 *
 * @example <MovementOrderDialog orderId={665} businessDate="2026-11-05" onClose={close} />
 */
export function MovementOrderDialog({
  orderId,
  businessDate,
  onClose,
}: MovementOrderDialogProps) {
  const { cash, loaded, error } = useMovementOrder(orderId);
  const actions = useOrderActions(cash, READ_ONLY);
  const now = useNow();
  const day = useMemo(
    () => buildReadOnlyDay(businessDate, loaded),
    [businessDate, loaded],
  );
  const reprint = useReprint(day);

  if (!loaded) {
    return (
      <Dialog title={`Pedido #${orderId}`} onClose={onClose}>
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : (
          <Skeleton label="Carregando o pedido…" />
        )}
      </Dialog>
    );
  }

  return (
    <OrderDetails
      cash={cash}
      order={loaded.order}
      day={day}
      locked
      actions={actions}
      now={now}
      onEdit={READ_ONLY}
      onCancel={READ_ONLY}
      onReprint={reprint}
      onClose={onClose}
      nightLabel={formatDayLabel(businessDate)}
    />
  );
}
