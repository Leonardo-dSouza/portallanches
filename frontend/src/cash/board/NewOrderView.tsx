import { useEffect, useRef, useState } from 'react';
import { useCashShortcuts } from '../../settings/app-settings-context';
import { focusChoice } from '../choice-keys';
import { quantityInOrder, visibleItems } from '../menu-grid';
import { MenuItemButton } from '../MenuGrid';
import type { MenuItem } from '../menu-lookup';
import { deskKeyHandlers, submitHandler } from '../order-form-keys';
import {
  ExistingItems,
  OldOrderHint,
  OrderFormDialogs,
  OrderFormHead,
  type OrderFormViewProps,
} from '../OrderForm';
import { OrderFormClosing } from '../OrderFormClosing';
import { OrderFormPayment } from '../OrderFormPayment';
import { OrderItemField } from '../OrderItemField';
import { OrderLines } from '../OrderLines';
import { SplitAddonPayment } from '../OrderSplitPayment';
import type { OrderFormSetup } from '../use-order-form-setup';
import { CategoryColumn } from './CategoryColumn';
import { CustomerBlock } from './CustomerSummary';
import { orderCategories } from './new-order-menu';

export interface NewOrderViewProps extends OrderFormViewProps {
  /** O número do último pedido salvo, até lançar o próximo item. */
  savedNumber: number | null;
  /** O pedido em edição mudou depois de aberto: salvar por cima apagaria a mudança. */
  outdated?: boolean;
}

/** Os itens da categoria em botões: um clique põe 1 e o foco volta ao Qtd. */
function ItemKeys({
  setup,
  category,
}: {
  setup: OrderFormSetup;
  category: string;
}) {
  const { form, refs } = setup;
  const pick = (item: MenuItem) => {
    form.items.pick(item);
    refs.quantity.current?.focus();
  };
  return (
    <div className="desk-items" role="group" aria-label="Itens do cardápio">
      {visibleItems(form.menu, '', category).map((item) => (
        <MenuItemButton
          key={item.id}
          item={item}
          quantity={quantityInOrder(form.items.lines, item.id)}
          onPick={pick}
        />
      ))}
    </div>
  );
}

/** Categorias, Qtd e Item e os botões da categoria aberta. */
function MenuSide({ setup, adding }: NewOrderViewProps) {
  const { form, refs } = setup;
  const categories = orderCategories(form.menu);
  const [chosen, setChosen] = useState<string | null>(null);
  // O cardápio pode mudar com a tela aberta: a categoria que saiu dá lugar à primeira.
  const active =
    chosen && categories.includes(chosen) ? chosen : (categories[0] ?? '');
  const savesOnDone = adding || form.free || form.values.type === 'IFOOD';
  const done = () =>
    savesOnDone ? void form.submit() : focusChoice(refs.payment.current);
  return (
    <>
      <CategoryColumn
        categories={categories}
        active={active}
        onSelect={setChosen}
      />
      <div className="desk-menu">
        <OrderItemField
          items={form.items}
          quantityRef={refs.quantity}
          inputRef={refs.item}
          onDone={done}
        />
        <ItemKeys setup={setup} category={active} />
      </div>
    </>
  );
}

function TicketPayment({ setup, day, editing, adding }: NewOrderViewProps) {
  const { form, refs } = setup;
  if (form.split.asksAddOn)
    return <SplitAddonPayment form={form} methods={day.paymentMethods} />;
  if (adding || form.values.type === 'IFOOD') return null;
  return (
    <OrderFormPayment
      form={form}
      day={day}
      editing={editing}
      refs={refs}
      onCancelSplit={() => focusChoice(refs.payment.current)}
      withPrepaid
    />
  );
}

/** Com a comanda cheia, a linha nova entrava fora da vista: rola até ela. */
function useNewestLineInView(lineCount: number) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const before = useRef(lineCount);
  useEffect(() => {
    if (lineCount > before.current)
      // O jsdom não tem `scrollIntoView`.
      scrollRef.current
        ?.querySelector('.order-line:last-child')
        ?.scrollIntoView?.({ block: 'nearest' });
    before.current = lineCount;
  }, [lineCount]);
  return scrollRef;
}

/** O que rola na comanda: quem pediu, as linhas e o pagamento. */
function TicketBody(props: NewOrderViewProps) {
  const { setup, day, editing, adding } = props;
  const { form, refs } = setup;
  const scrollRef = useNewestLineInView(form.items.lines.length);
  return (
    <div ref={scrollRef} className="desk-ticket-scroll">
      <ExistingItems adding={adding} />
      {!adding && <CustomerBlock form={form} zones={day.zones} refs={refs} />}
      <OldOrderHint editing={editing} />
      <OrderLines
        items={form.items}
        menu={form.menu}
        panel={setup.panel}
        saved={form.savedLines}
      />
      <div className="desk-payment">
        <TicketPayment {...props} />
      </div>
    </div>
  );
}

/** O que fica sempre à vista: total, avisos e Salvar. */
function TicketFoot(props: NewOrderViewProps) {
  const { setup, savedNumber } = props;
  return (
    <div className="desk-ticket-foot">
      {props.outdated && (
        <p className="form-error" role="alert">
          O pedido mudou depois que a edição abriu. Cancele e abra de novo para
          não apagar a mudança.
        </p>
      )}
      <p className="desk-saved" role="status">
        {savedNumber !== null && `Pedido #${savedNumber} salvo`}
      </p>
      <OrderFormClosing
        form={setup.form}
        editing={props.editing}
        adding={props.adding}
        clear={setup.clear}
        onCancelEdit={props.onCancelEdit}
        saveLabel={setup.autoPrint ? 'Salvar e imprimir' : undefined}
        withDiscountKey
      />
    </div>
  );
}

/**
 * A comanda em três colunas (2026-12-23): categorias, itens em botões e o pedido. Tudo num
 * formulário só: os atalhos valem em qualquer campo.
 *
 * @example <NewOrderView {...props} setup={setup} savedNumber={null} />
 */
export function NewOrderView(props: NewOrderViewProps) {
  const { form, stock } = props.setup;
  const keys = deskKeyHandlers(props, useCashShortcuts());
  return (
    <>
      <form className="desk-order" onSubmit={submitHandler(form)} {...keys}>
        <MenuSide {...props} />
        <div className="card order-form desk-ticket">
          <OrderFormHead {...props} />
          <TicketBody {...props} />
          <TicketFoot {...props} />
        </div>
      </form>
      {/* Fora do <form>: o submit da janela não pode virar o "Salvar" da comanda. */}
      <OrderFormDialogs form={form} stock={stock} />
    </>
  );
}
