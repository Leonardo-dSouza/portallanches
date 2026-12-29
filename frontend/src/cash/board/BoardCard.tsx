import { HandCoins } from 'lucide-react';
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
import { StepKey } from './StepKey';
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

/**
 * Um pedido em preparo no quadro: a faixa de cima muda de cor com a espera, e as três teclas
 * são escritas (2026-12-28: só com ícone ninguém sabia o que faziam). O clique fora delas abre a
 * janela do pedido, onde fica o Reimprimir.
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
        <StepKey order={order} actions={keys.actions} />
        <button
          type="button"
          className="button button-secondary board-add-key"
          title="Acrescentar item ao pedido"
          onClick={() => keys.onAdd(order)}
        >
          {/* Em 1024 px só "Adicionar" fica à vista; o leitor de tela lê "Adicionar item". */}
          Adicionar <span className="key-word-extra">item</span>
        </button>
        <button
          type="button"
          className="button button-secondary"
          title="Editar pedido"
          onClick={() => keys.onEdit(order)}
        >
          Editar
        </button>
      </footer>
    </article>
  );
}
