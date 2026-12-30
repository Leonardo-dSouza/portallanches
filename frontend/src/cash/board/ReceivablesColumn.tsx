import { Check, HandCoins, ListPlus } from 'lucide-react';
import type { ReactNode } from 'react';
import { centsToMoney, formatMoney } from '../../api/money';
import type { Order } from '../../api/types';
import {
  MopedIcon,
  StorefrontIcon,
  type AppIcon,
} from '../../components/phosphor-icons';
import { openUnlessButton } from '../row-click';
import type { CashDay } from '../use-cash-day';
import type { BoardKeys } from './board-keys';
import { cardPlaceText, clockText } from './card-text';
import { KindTag } from './KindTag';
import { ColumnTitle } from './ColumnRail';
import { fiadoDueText } from './fiado-due-text';
import type { CourierDebt, Receivables } from './receivables';

interface ReceivablesColumnProps {
  day: CashDay;
  due: Receivables;
  keys: BoardKeys;
  /** O título da coluna vazia a recolhe. */
  onCollapse(): void;
  /** Fiados de outras noites a cobrar ficam na Lista. */
  onShowList(): void;
}

const moneyOf = (cents: number): string => formatMoney(centsToMoney(cents));

interface DueCardProps {
  order: Order;
  day: CashDay;
  /** O que falta receber: no dividido, menos que o valor do pedido. */
  amount: string;
  /** "entregue" ou "saiu", antes da hora. */
  moved: string;
  tag: string;
  onOpen(order: Order): void;
  children: ReactNode;
}

function DueCard(props: DueCardProps) {
  const { order, day, onOpen } = props;
  const what = `${props.moved} ${clockText(order.statusChangedAt)}`;
  const about = [order.customerName, cardPlaceText(order, day), what];
  return (
    <article
      className="board-due"
      aria-label={`Pedido #${order.dayNumber}`}
      onClick={(event) => openUnlessButton(event, () => onOpen(order))}
    >
      <header>
        <button
          type="button"
          className="board-card-number"
          aria-label={`Ver pedido #${order.dayNumber}`}
          title="Ver o pedido inteiro"
          onClick={() => onOpen(order)}
        >
          #{order.dayNumber}
        </button>
        {order.type && <KindTag type={order.type} />}
        <strong>{props.amount}</strong>
      </header>
      <p>{about.filter(Boolean).join(', ')}</p>
      <footer>
        <span className="tag payment-tag" data-tone="open">
          {props.tag}
        </span>
        {props.children}
      </footer>
    </article>
  );
}

type DueItemProps = Pick<ReceivablesColumnProps, 'day' | 'keys'>;

function CounterDue({ order, day, keys }: DueItemProps & { order: Order }) {
  return (
    <DueCard
      {...{ order, day }}
      amount={formatMoney(order.amount)}
      moved="entregue"
      tag="A pagar"
      onOpen={keys.onOpen}
    >
      <button
        type="button"
        className="button button-secondary board-due-add"
        title="Acrescentar item ao pedido"
        onClick={() => keys.onAdd(order)}
      >
        {/* "Adicionar" escrito; em 1024 px só o ícone cabe. O leitor de tela lê "Adicionar item". */}
        <ListPlus aria-hidden />
        <span className="board-due-add-word">Adicionar</span>{' '}
        <span className="sr-only">item</span>
      </button>
      <button
        type="button"
        className="button"
        title="Receber o pagamento (entra na gaveta desta noite)"
        onClick={() => keys.onReceive(order)}
      >
        <HandCoins aria-hidden />
        Receber
      </button>
    </DueCard>
  );
}

function CourierDue({ debt, day, keys }: DueItemProps & { debt: CourierDebt }) {
  const { order, cents, partial } = debt;
  const busy = keys.actions.isBusy(order);
  return (
    <DueCard
      {...{ order, day }}
      amount={moneyOf(cents)}
      moved="saiu"
      tag={partial ? `Dinheiro, parte de ${moneyOf(cents)}` : 'Dinheiro'}
      onOpen={keys.onOpen}
    >
      <button
        type="button"
        className="button button-secondary"
        title="O motoboy voltou com o dinheiro desta entrega"
        disabled={busy}
        aria-busy={busy}
        onClick={() => keys.actions.settle(order)}
      >
        <Check aria-hidden />
        Motoboy acertou
      </button>
    </DueCard>
  );
}

function DueSection(props: {
  title: string;
  Icon: AppIcon;
  count: number;
  children: ReactNode;
}) {
  if (props.count === 0) return null;
  return (
    <>
      <h3 className="board-due-title">
        <props.Icon aria-hidden />
        {props.title}
        <span>{props.count}</span>
      </h3>
      {props.children}
    </>
  );
}

/** O que não entra no total: contas ainda em preparo e os fiados de outras noites. */
function DueNotes({
  preparing,
  dueCount,
  onShowList,
}: {
  preparing: { orders: Order[]; cents: number };
  dueCount: number;
  onShowList(): void;
}) {
  const numbers = preparing.orders.map((order) => `#${order.dayNumber}`);
  return (
    <>
      {numbers.length > 0 && (
        <p className="board-due-note">
          Ainda em preparo:{' '}
          <b>
            {numbers.join(', ')}, {moneyOf(preparing.cents)}
          </b>
        </p>
      )}
      {dueCount > 0 && (
        <button
          type="button"
          className="board-link"
          title="Abrir a Lista, onde eles são recebidos"
          onClick={onShowList}
        >
          {fiadoDueText(dueCount)}
        </button>
      )}
    </>
  );
}

/**
 * O dinheiro que ainda não entrou: contas do balcão já entregues e as entregas em Dinheiro que
 * estão com o motoboy, com o total no título.
 *
 * @example <ReceivablesColumn day={day} due={due} keys={keys} onCollapse={close} onShowList={showList} />
 */
export function ReceivablesColumn(props: ReceivablesColumnProps) {
  const { day, due, keys, onCollapse, onShowList } = props;
  const nothing = due.counter.length + due.courier.length === 0;
  return (
    <section className="board-column" aria-label="A receber">
      <div className="board-column-head">
        <ColumnTitle onCollapse={nothing ? onCollapse : null}>
          A receber
        </ColumnTitle>
        <strong className="board-total">{moneyOf(due.totalCents)}</strong>
      </div>
      <div className="board-column-scroll board-dues">
        {nothing && <p className="board-empty">Nada a receber agora.</p>}
        <DueSection
          title="No balcão"
          Icon={StorefrontIcon}
          count={due.counter.length}
        >
          {due.counter.map((order) => (
            <CounterDue key={order.id} {...{ order, day, keys }} />
          ))}
        </DueSection>
        <DueSection
          title="Com o motoboy"
          Icon={MopedIcon}
          count={due.courier.length}
        >
          {due.courier.map((debt) => (
            <CourierDue key={debt.order.id} {...{ debt, day, keys }} />
          ))}
        </DueSection>
        <DueNotes
          preparing={due.preparing}
          dueCount={day.fiadoDue.length}
          onShowList={onShowList}
        />
      </div>
    </section>
  );
}
