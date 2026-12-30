import { formatMoney } from '../api/money';
import type { StockApi } from '../api/stock-api';
import type { Order } from '../api/types';
import { Clock, Printer } from 'lucide-react';
import { SwitchField } from '../components/SwitchField';
import { ManagerAuthDialog } from '../manager/ManagerAuthDialog';
import { DiscountDialog } from './discount/DiscountDialog';
import { HomonymAddressDialog } from './HomonymAddressDialog';
import { StockOutDialog } from './StockOutDialog';
import { ItemTree } from './ItemTree';
import { treeOfOrderItems } from './item-tree';
import { useCashShortcuts } from '../settings/app-settings-context';
import { OrderFormClosing } from './OrderFormClosing';
import { OrderFormFields } from './OrderFormFields';
import { OrderFormPayment } from './OrderFormPayment';
import { OrderItemField } from './OrderItemField';
import { OrderLines } from './OrderLines';
import { focusChoice } from './choice-keys';
import { formatOrderTime } from './order-time';
import { SplitAddonPayment } from './OrderSplitPayment';
import { deskKeyHandlers, submitHandler } from './order-form-keys';
import type { OrderFormState } from './use-order-form';
import {
  useOrderFormSetup,
  type OrderFormSetup,
  type OrderFormSetupInput,
} from './use-order-form-setup';
import { PhoneOrderSteps } from './PhoneOrderSteps';

export interface OrderFormProps extends OrderFormSetupInput {
  onCancelEdit(): void;
}

/** As props do OrderForm mais o que o `useOrderFormSetup` montou, para as duas telas. */
export interface OrderFormViewProps extends OrderFormProps {
  setup: OrderFormSetup;
}

/**
 * As janelas da comanda: desconto, senha do admin, homônimo e falta de estoque.
 *
 * @example <OrderFormDialogs form={form} stock={stock} />
 */
export function OrderFormDialogs({
  form,
  stock,
}: {
  form: OrderFormState;
  stock: StockApi;
}) {
  return (
    <>
      {/* Fora do <form>: o submit da janela não pode virar o "Salvar" da comanda. As teclas
        1 e 2 da janela do homônimo também não podem virar formas de pagamento. */}
      <DiscountDialog form={form} />
      <ManagerAuthDialog retry={form.retry} />
      <HomonymAddressDialog question={form.homonym} />
      {form.stockOut && (
        <StockOutDialog
          items={form.stockOut.items}
          stock={stock}
          mode={form.stockOut.mode}
          onRetrySave={form.stockOut.retrySave}
          onCancel={form.stockOut.dismiss}
        />
      )}
    </>
  );
}

/** Título da faixa: pedido novo, edição ou acréscimo (com o nome, se houver). */
function orderFormTitle(editing: Order | null, adding?: Order | null): string {
  if (adding)
    return `Acrescentar ao #${adding.dayNumber}${adding.customerName ? ` · ${adding.customerName}` : ''}`;
  return editing ? `Editando #${editing.dayNumber}` : 'Novo pedido';
}

/**
 * A faixa do título, com o interruptor da impressão.
 *
 * @example <OrderFormHead {...props} setup={setup} />
 */
export function OrderFormHead({ editing, adding, setup }: OrderFormViewProps) {
  const targetOrder = adding ?? editing;
  return (
    <div
      className="order-form-head"
      data-editing={targetOrder ? true : undefined}
    >
      <h2>
        {orderFormTitle(editing, adding)}
        {targetOrder && (
          <small title="Hora do lançamento">
            <Clock aria-hidden />
            <span className="sr-only">lançado às</span>
            {formatOrderTime(targetOrder.createdAt)}
          </small>
        )}
      </h2>
      <SwitchField
        label="Imprimir ao salvar"
        checked={setup.autoPrint}
        onChange={setup.setAutoPrint}
        Icon={Printer}
      />
    </div>
  );
}

/**
 * Acrescentar item: os itens que o pedido já tem, só para ver.
 *
 * @example <ExistingItems adding={order} />
 */
export function ExistingItems({ adding }: { adding?: Order | null }) {
  if (!adding) return null;
  return (
    <div className="order-form-existing-items" aria-label="Itens atuais">
      <ItemTree rows={treeOfOrderItems(adding.items)} />
    </div>
  );
}

/** @example <OldOrderHint editing={order} /> */
export function OldOrderHint({ editing }: { editing: Order | null }) {
  if (!editing || editing.items.length > 0) return null;
  return (
    <p className="hint">
      Pedido antigo, só com o valor ({formatMoney(editing.amount)}): lance os
      itens.
    </p>
  );
}

/** Totais, avisos e os botões do fim da comanda. */
function OrderFormFooter(props: OrderFormViewProps) {
  const { form, clear } = props.setup;
  const { day, editing, adding } = props;
  return (
    <>
      {form.split.asksAddOn && (
        <SplitAddonPayment form={form} methods={day.paymentMethods} />
      )}
      <OrderFormClosing
        form={form}
        editing={editing}
        adding={adding}
        clear={clear}
        onCancelEdit={props.onCancelEdit}
        withDiscountKey
      />
    </>
  );
}

/** Qtd e Item (com a busca) e as linhas já lançadas na comanda. */
function OrderItemsEntry({
  setup,
  onDone,
}: OrderFormViewProps & { onDone(): void }) {
  const { form, refs } = setup;
  return (
    <>
      <OrderItemField
        items={form.items}
        quantityRef={refs.quantity}
        inputRef={refs.item}
        onDone={onDone}
      />
      <OrderLines
        items={form.items}
        menu={form.menu}
        panel={setup.panel}
        saved={form.savedLines}
      />
    </>
  );
}

function DeskOrderForm(props: OrderFormViewProps) {
  const { day, adding, setup } = props;
  const { form, refs } = setup;
  const keys = deskKeyHandlers(props, useCashShortcuts());
  const isIfood = form.values.type === 'IFOOD';
  const focusPayment = () => focusChoice(refs.payment.current);
  const submitNow = () => void form.submit();
  return (
    <>
      <form
        className="card order-form"
        onSubmit={submitHandler(form)}
        {...keys}
      >
        {/* O interruptor subiu para a faixa do título (2026-10-11): embaixo do Salvar, ele
          empurrava o botão para fora da tela de 1366×768. Por PC: só o do caixa tem a
          térmica e o Chrome com --kiosk-printing. */}
        {/* Editando (2026-10-15): faixa carvão, para ninguém achar que é um pedido novo. */}
        <OrderFormHead {...props} />
        <ExistingItems adding={adding} />
        {!adding && (
          <OrderFormFields
            form={form}
            zones={day.zones}
            customerNameRef={refs.customerName}
            nameRef={refs.name}
          />
        )}
        <OldOrderHint editing={props.editing} />
        <OrderItemsEntry
          {...props}
          onDone={adding || isIfood || form.free ? submitNow : focusPayment}
        />
        {!adding && !isIfood && (
          <OrderFormPayment
            form={form}
            day={day}
            editing={props.editing}
            refs={refs}
            onCancelSplit={focusPayment}
            withPrepaid
          />
        )}
        <OrderFormFooter {...props} />
      </form>
      {/* Fora do <form>: o submit da janela não pode virar o "Salvar" da comanda. As teclas
        1 e 2 da janela do homônimo também não podem virar formas de pagamento. */}
      <OrderFormDialogs form={form} stock={setup.stock} />
    </>
  );
}

function PhoneOrderForm(props: OrderFormViewProps) {
  const { form, phoneStep, stock } = props.setup;
  return (
    <>
      <form
        className="card order-form order-form-phone"
        onSubmit={submitHandler(form)}
      >
        <PhoneOrderSteps
          day={props.day}
          editing={props.editing}
          adding={props.adding}
          form={form}
          step={phoneStep.step}
          onGoToClose={phoneStep.goToClose}
          onGoToBuild={phoneStep.goToBuild}
          onCancelEdit={props.onCancelEdit}
        />
      </form>
      {/* Fora do <form>: o submit da janela não pode virar o "Salvar" da comanda. */}
      <OrderFormDialogs form={form} stock={stock} />
    </>
  );
}

/**
 * A comanda: digitação em sequência, pensada para copiar as comandas de papel no fim da
 * noite sem tirar a mão do bloco numérico (Qtd → Enter → Item → Enter; no fim, Enter com os
 * dois vazios → 1 a 4 → [meio da maquininha 1 a 3] → Enter).
 *
 * No celular (2026-11-05): renderiza as duas telas do modo garçom (PhoneOrderSteps), sem o
 * campo Qtd; `useIsPhone` aceita `matchMediaFn` para controle nos testes.
 */
export function OrderForm(props: OrderFormProps) {
  const setup = useOrderFormSetup(props);
  if (setup.isPhone) return <PhoneOrderForm {...props} setup={setup} />;
  return <DeskOrderForm {...props} setup={setup} />;
}
