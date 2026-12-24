import {
  Check,
  HandCoins,
  ListPlus,
  Pencil,
  Printer,
  Truck,
  type LucideIcon,
} from 'lucide-react';
import { formatMoney } from '../../api/money';
import type { Order, OrderWaitLimits } from '../../api/types';
import { useTicketSettings } from '../../print/ticket-settings';
import { detailsOf, nameWithMark, treeOfOrderItems } from '../item-tree';
import { isOpenAccount } from '../order-filters';
import { elapsedLabel } from '../order-status-view';
import { openUnlessButton } from '../row-click';
import type { CashDay } from '../use-cash-day';
import type { BoardKeys } from './board-keys';
import { cardPaymentText, cardPlaceText } from './card-text';
import { KindTag } from './KindTag';
import { waitLevel } from './wait-level';

interface BoardCardProps {
  order: Order;
  day: CashDay;
  now: Date;
  limits: OrderWaitLimits;
  keys: BoardKeys;
}

/** Número e nome (no iFood, a etiqueta: ele divide a coluna com o balcão) e há quanto tempo. */
function CardHead({ order, now, keys }: BoardCardProps) {
  return (
    <header className="board-card-head">
      <button
        type="button"
        className="board-card-number"
        aria-label={`Ver pedido #${order.dayNumber}`}
        title="Ver o pedido inteiro"
        onClick={() => keys.onOpen(order)}
      >
        #{order.dayNumber}
      </button>
      {order.type === 'IFOOD' ? (
        <KindTag type="IFOOD" />
      ) : (
        <strong>{order.customerName}</strong>
      )}
      <time dateTime={order.statusChangedAt}>
        {elapsedLabel(order.statusChangedAt, now).replace(/^há /, '')}
      </time>
    </header>
  );
}

function CardItems({ order, day }: Pick<BoardCardProps, 'order' | 'day'>) {
  const { artisanalMark } = useTicketSettings();
  const place = cardPlaceText(order, day);
  return (
    <div className="board-card-body">
      {place && <p className="board-card-place">{place}</p>}
      {treeOfOrderItems(order.items).map((row) => {
        const details = detailsOf(row);
        return (
          <div key={row.key}>
            <p>{`${row.quantity}× ${nameWithMark(row, artisanalMark)}`}</p>
            {details.length > 0 && (
              <p className="board-card-details">{details.join(', ')}</p>
            )}
          </div>
        );
      })}
    </div>
  );
}

function CardPayment({ order, day, keys }: BoardCardProps) {
  return (
    <div className="board-card-payment">
      {isOpenAccount(order) ? (
        <>
          <span className="tag payment-tag" data-tone="open">
            A pagar
          </span>
          <button
            type="button"
            className="button button-secondary button-sm"
            title="Receber o pagamento (entra na gaveta desta noite)"
            onClick={() => keys.onReceive(order)}
          >
            <HandCoins aria-hidden />
            Receber
          </button>
        </>
      ) : (
        <span>{cardPaymentText(order, day)}</span>
      )}
      <strong>{formatMoney(order.amount)}</strong>
    </div>
  );
}

/** Despachar na entrega (escuro, caminhão); Entregar no balcão e no iFood (mostarda). */
function StepKey({ order, keys }: Pick<BoardCardProps, 'order' | 'keys'>) {
  const isDelivery = order.type === 'DELIVERY';
  const busy = keys.actions.isBusy(order);
  const Icon = isDelivery ? Truck : Check;
  return (
    <button
      type="button"
      className="button board-step-key"
      data-kind={order.type}
      disabled={busy}
      aria-busy={busy}
      onClick={() => keys.actions.advance(order)}
    >
      <Icon aria-hidden />
      {isDelivery ? 'Despachar' : 'Entregar'}
    </button>
  );
}

/**
 * Tecla só com ícone, com o nome no leitor de tela e na dica (teste pedido em 2026-12-23).
 *
 * @example <IconKey label="Editar" Icon={Pencil} onPress={edit} />
 */
export function IconKey({
  label,
  Icon,
  onPress,
}: {
  label: string;
  Icon: LucideIcon;
  onPress(): void;
}) {
  return (
    <button
      type="button"
      className="button button-secondary board-icon-key"
      aria-label={label}
      title={label}
      onClick={onPress}
    >
      <Icon aria-hidden />
    </button>
  );
}

/**
 * Um pedido em preparo no quadro: a faixa de cima muda de cor com a espera, e as teclas andam com
 * ele. O clique fora das teclas abre a janela do pedido.
 *
 * @example <BoardCard order={order} day={day} now={now} limits={limits} keys={keys} />
 */
export function BoardCard(props: BoardCardProps) {
  const { order, now, limits, keys } = props;
  return (
    <article
      className="board-card"
      aria-label={`Pedido #${order.dayNumber}`}
      data-wait={waitLevel(order.statusChangedAt, now, limits)}
      onClick={(event) => openUnlessButton(event, () => keys.onOpen(order))}
    >
      <CardHead {...props} />
      <CardItems {...props} />
      <CardPayment {...props} />
      <footer className="board-card-keys">
        <StepKey {...props} />
        <IconKey
          label="Adicionar item"
          Icon={ListPlus}
          onPress={() => keys.onAdd(order)}
        />
        <IconKey
          label="Editar"
          Icon={Pencil}
          onPress={() => keys.onEdit(order)}
        />
        <IconKey
          label="Imprimir"
          Icon={Printer}
          onPress={() => keys.onReprint(order)}
        />
      </footer>
    </article>
  );
}
