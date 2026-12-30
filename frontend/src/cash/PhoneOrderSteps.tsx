import { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import type { Order } from '../api/types';
import { ItemTree } from './ItemTree';
import { treeOfOrderItems } from './item-tree';
import { ComandaBar } from './ComandaBar';
import { MenuGrid } from './MenuGrid';
import { OrderFormClosing } from './OrderFormClosing';
import { OrderFormFields } from './OrderFormFields';
import { OrderItemField } from './OrderItemField';
import { OrderLines } from './OrderLines';
import { OrderFormPayment } from './OrderFormPayment';
import { focusChoice } from './choice-keys';
import { SplitAddonPayment } from './OrderSplitPayment';
import { categoriesOf } from './menu-grid';
import { sellableMenu } from './line-choice';
import { useConfirmTwice, type ConfirmTwice } from './use-confirm-twice';
import { useAddonPanel, type AddonPanelState } from './use-addon-panel';
import type { CashDay } from './use-cash-day';
import type { OrderFormState } from './use-order-form';
import { useOrderFormRefs, type OrderFormRefs } from './use-order-form-setup';
import type { PhoneOrderStep } from './use-phone-order-step';
import { FormError } from '../components/FormError';

/** Título da tela FECHAR: "Acrescentar ao #N", "Editando #N" ou "Fechar pedido". */
function CloseScreenTitle({
  editing,
  adding,
}: {
  editing: Order | null;
  adding?: Order | null;
}) {
  if (adding) return <h2>Acrescentar ao #{adding.dayNumber}</h2>;
  if (editing) return <h2>Editando #{editing.dayNumber}</h2>;
  return <h2>Fechar pedido</h2>;
}

/** Faixa no topo da tela MONTAR ao acrescentar item no celular. */
function PhoneBuildBanner({
  adding,
  onCancel,
}: {
  adding: Order;
  onCancel(): void;
}) {
  return (
    <div className="phone-build-add-banner">
      <button
        type="button"
        className="button button-secondary button-sm"
        onClick={onCancel}
      >
        <ArrowLeft aria-hidden />
        Voltar
      </button>
      <span className="phone-build-add-title">
        Acrescentar ao #{adding.dayNumber}
        {adding.customerName ? ` · ${adding.customerName}` : ''}
      </span>
    </div>
  );
}

export interface PhoneOrderStepsProps {
  day: CashDay;
  editing: Order | null;
  adding?: Order | null;
  form: OrderFormState;
  step: PhoneOrderStep;
  onGoToClose(): void;
  onGoToBuild(): void;
  onCancelEdit(): void;
}

/** A categoria escolhida fica no pai: voltar do FECHAR mantém a mesma aba do cardápio. */
interface PhoneBuildProps extends PhoneOrderStepsProps {
  refs: OrderFormRefs;
  activeCategory: string;
  onCategoryChange(category: string): void;
}

interface PhoneCloseProps extends PhoneOrderStepsProps {
  refs: OrderFormRefs;
  panel: AddonPanelState;
  clear: ConfirmTwice;
}

/** Tela MONTAR: busca, chips de categoria, grade de itens e a barra da comanda. */
function PhoneBuildScreen(props: PhoneBuildProps) {
  const { day, adding, form, onGoToClose } = props;
  return (
    <>
      {adding && (
        <PhoneBuildBanner adding={adding} onCancel={props.onCancelEdit} />
      )}
      <div className="phone-build-search">
        <OrderItemField
          items={form.items}
          quantityRef={props.refs.quantity}
          inputRef={props.refs.item}
          onDone={adding ? () => void form.submit() : onGoToClose}
          phoneMode
        />
      </div>
      <FormError message={form.error} />
      <MenuGrid
        menu={sellableMenu(day.menu)}
        lines={form.items.lines}
        searchText={form.items.text}
        activeCategory={props.activeCategory}
        onCategoryChange={props.onCategoryChange}
        onPick={(item) => form.items.pick(item)}
      />
      <ComandaBar
        lines={form.items.lines}
        discount={form.values.discount}
        onOpenClose={onGoToClose}
      />
    </>
  );
}

function PhoneCloseHead({ editing, adding, onGoToBuild }: PhoneCloseProps) {
  return (
    <>
      <div className="phone-close-head">
        <button
          type="button"
          className="button button-secondary button-sm"
          onClick={onGoToBuild}
        >
          <ArrowLeft aria-hidden />
          Cardápio
        </button>
        <CloseScreenTitle editing={editing} adding={adding} />
      </div>
      {adding && (
        <div className="phone-close-existing-items" aria-label="Itens atuais">
          <ItemTree rows={treeOfOrderItems(adding.items)} />
        </div>
      )}
    </>
  );
}

/** Pedido novo ou edição: tipo, cliente e pagamento (acrescentar item não mexe neles). */
function PhoneClosePayment({ day, editing, form, refs }: PhoneCloseProps) {
  return (
    <>
      <OrderFormFields
        form={form}
        zones={day.zones}
        customerNameRef={refs.customerName}
        nameRef={refs.name}
      />
      <OrderFormPayment
        form={form}
        day={day}
        editing={editing}
        refs={refs}
        onCancelSplit={() => focusChoice(refs.payment.current)}
      />
    </>
  );
}

/** Tela FECHAR: linhas da comanda, pagamento, totais e o Salvar. */
function PhoneCloseScreen(props: PhoneCloseProps) {
  const { day, form, adding } = props;
  return (
    <>
      <PhoneCloseHead {...props} />
      {/* O OrderLines já abre o painel de adicionais embaixo da linha; no celular ele não foca
          a Observação, para o teclado não cobrir os adicionais. */}
      <OrderLines
        items={form.items}
        menu={day.menu}
        panel={props.panel}
        saved={form.savedLines}
        autoFocusNote={false}
      />
      {form.split.asksAddOn && (
        <SplitAddonPayment form={form} methods={day.paymentMethods} />
      )}
      {!adding && <PhoneClosePayment {...props} />}
      <OrderFormClosing
        form={form}
        editing={props.editing}
        adding={adding}
        clear={props.clear}
        onCancelEdit={props.onCancelEdit}
      />
      <div className="phone-close-extra-space" aria-hidden />
    </>
  );
}

/**
 * Duas telas do modo garçom no celular (2026-11-05):
 *   MONTAR — campo de busca, chips de categoria, grade de itens e barra fixa de resumo.
 *   FECHAR — linhas da comanda, pagamento, totais e botão Salvar.
 */
export function PhoneOrderSteps(props: PhoneOrderStepsProps) {
  const categories = categoriesOf(sellableMenu(props.day.menu));
  const [activeCategory, setActiveCategory] = useState(categories[0] ?? '');
  // No celular (2026-11-05): sem campo Qtd, o `refs.quantity` nunca monta e os focus() de
  // use-order-form.ts não abrem o teclado móvel automaticamente.
  const refs = useOrderFormRefs();
  const panel = useAddonPanel(refs.quantity);
  const clear = useConfirmTwice(props.form.clearAll);
  if (props.step === 'build')
    return (
      <PhoneBuildScreen
        {...props}
        refs={refs}
        activeCategory={activeCategory}
        onCategoryChange={setActiveCategory}
      />
    );
  return (
    <PhoneCloseScreen {...props} refs={refs} panel={panel} clear={clear} />
  );
}
