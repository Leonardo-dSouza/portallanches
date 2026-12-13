import type { FormEvent, KeyboardEvent } from 'react';
import { formatMoney } from '../api/money';
import type { StockApi } from '../api/stock-api';
import type { CashShortcuts, Order } from '../api/types';
import { Clock, Printer } from 'lucide-react';
import { SwitchField } from '../components/SwitchField';
import { ManagerAuthDialog } from '../manager/ManagerAuthDialog';
import { HomonymAddressDialog } from './HomonymAddressDialog';
import { StockOutDialog } from './StockOutDialog';
import { ItemTree } from './ItemTree';
import { treeOfOrderItems } from './item-tree';
import { useCashShortcuts } from '../settings/app-settings-context';
import { OrderFormActions } from './OrderFormActions';
import { OrderFormFields } from './OrderFormFields';
import { OrderFormPayment } from './OrderFormPayment';
import { OrderItemField } from './OrderItemField';
import { OrderLines } from './OrderLines';
import { focusChoice } from './choice-keys';
import { formatOrderTime } from './order-time';
import { SplitAddonPayment } from './OrderSplitPayment';
import { OrderTotals } from './OrderTotals';
import { matchesShortcut } from './shortcut-keys';
import type { ConfirmTwice } from './use-confirm-twice';
import type { AddonPanelState } from './use-addon-panel';
import type { OrderFormState } from './use-order-form';
import {
  useOrderFormSetup,
  type OrderFormSetup,
  type OrderFormSetupInput,
} from './use-order-form-setup';
import { PhoneOrderSteps } from './PhoneOrderSteps';
import { FormError } from '../components/FormError';

interface OrderFormProps extends OrderFormSetupInput {
  onCancelEdit(): void;
}

/** As props do OrderForm mais o que o `useOrderFormSetup` montou, para as duas telas. */
interface OrderFormViewProps extends OrderFormProps {
  setup: OrderFormSetup;
}

/** Enter num campo da entrega vai para o próximo campo (como Tab), sem salvar pela metade. */
function focusNextField(form: HTMLFormElement, current: HTMLElement): void {
  const fields = [
    ...form.querySelectorAll<HTMLElement>('input:not([type=radio])'),
  ];
  fields[fields.indexOf(current) + 1]?.focus();
}

interface ShortcutTargets {
  form: OrderFormState;
  panel: AddonPanelState;
  clear: ConfirmTwice;
  editing: boolean;
  adding: boolean;
}

/** O que cada atalho de Cadastros → Comanda e ajustes faz (2026-10-15: teclas escolhidas). */
function runShortcut(action: keyof CashShortcuts, targets: ShortcutTargets) {
  const { form, panel, clear, editing, adding } = targets;
  if (action === 'save') void form.submit();
  if (action === 'toggleType' && !adding) form.toggleType();
  if (action === 'toggleDining' && !adding) form.toggleDining();
  if (action === 'addons') panel.openLast(form.items.lines);
  if (action === 'clearAll' && !editing) clear.press();
}

/**
 * Atalhos na captura: valem de qualquer campo, antes do Enter do Item ou do pagamento (senão
 * um Shift+Enter escolhido para salvar viraria "pôr o item").
 */
function shortcutHandler(shortcuts: CashShortcuts, targets: ShortcutTargets) {
  const actions = Object.keys(shortcuts) as (keyof CashShortcuts)[];
  return (event: KeyboardEvent<HTMLFormElement>) => {
    const action = actions.find((name) =>
      matchesShortcut(event, shortcuts[name]),
    );
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    if (action !== 'clearAll') targets.clear.disarm();
    runShortcut(action, targets);
  };
}

/** Enter num campo da entrega vai ao próximo; qualquer outra tecla desarma o Limpar tudo. */
function fieldKeyHandler(clear: ConfirmTwice) {
  return (event: KeyboardEvent<HTMLFormElement>) => {
    clear.disarm();
    if (event.defaultPrevented) return;
    if (event.key !== 'Enter' || event.ctrlKey || event.shiftKey) return;
    if (!(event.target instanceof HTMLInputElement)) return;
    event.preventDefault();
    focusNextField(event.currentTarget, event.target);
  };
}

function OrderFormDialogs({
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

function submitHandler(form: OrderFormState) {
  return (event: FormEvent) => {
    event.preventDefault();
    void form.submit();
  };
}

/** Título da faixa: pedido novo, edição ou acréscimo (com o nome, se houver). */
function orderFormTitle(editing: Order | null, adding?: Order | null): string {
  if (adding)
    return `Acrescentar ao #${adding.dayNumber}${adding.customerName ? ` · ${adding.customerName}` : ''}`;
  return editing ? `Editando #${editing.dayNumber}` : 'Novo pedido';
}

function OrderFormHead({ editing, adding, setup }: OrderFormViewProps) {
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

/** Acrescentar item: os itens que o pedido já tem, só para ver. */
function ExistingItems({ adding }: { adding?: Order | null }) {
  if (!adding) return null;
  return (
    <div className="order-form-existing-items" aria-label="Itens atuais">
      <ItemTree rows={treeOfOrderItems(adding.items)} />
    </div>
  );
}

function OldOrderHint({ editing }: { editing: Order | null }) {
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
      <OrderTotals form={form} editing={adding ?? editing} />
      {form.notice && (
        <p className="form-notice" role="status">
          {form.notice}
        </p>
      )}
      <FormError message={form.error} />
      <OrderFormActions
        form={form}
        editing={editing}
        adding={adding}
        onCancelEdit={props.onCancelEdit}
        clear={clear}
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

/** As teclas da comanda no PC: atalhos na captura e o Enter que anda pelos campos. */
function deskKeyHandlers(props: OrderFormViewProps, shortcuts: CashShortcuts) {
  const { form, panel, clear } = props.setup;
  const targets = {
    form,
    panel,
    clear,
    editing: props.editing !== null,
    adding: Boolean(props.adding),
  };
  return {
    onKeyDownCapture: shortcutHandler(shortcuts, targets),
    onKeyDown: fieldKeyHandler(clear),
  };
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
          onDone={adding || isIfood ? submitNow : focusPayment}
        />
        {!adding && !isIfood && (
          <OrderFormPayment
            form={form}
            day={day}
            editing={props.editing}
            refs={refs}
            onCancelSplit={focusPayment}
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
