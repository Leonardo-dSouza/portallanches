import type { FormEvent, KeyboardEvent, RefObject } from 'react';
import { Printer, UtensilsCrossed } from 'lucide-react';
import type { CashApi } from '../api/cash-api';
import type { StaffConsumption } from '../api/staff-consumption-types';
import type { CashShortcuts } from '../api/types';
import { OrderItemField } from '../cash/OrderItemField';
import { OrderLines } from '../cash/OrderLines';
import { matchesShortcut } from '../cash/shortcut-keys';
import type { AddonPanelState } from '../cash/use-addon-panel';
import type { CashDay } from '../cash/use-cash-day';
import { SwitchField } from '../components/SwitchField';
import { TextField } from '../components/TextField';
import { useCashShortcuts } from '../settings/app-settings-context';
import {
  useConsumptionFormSetup,
  type ConsumptionFormSetup,
} from './use-consumption-form-setup';
import type { StaffConsumptionFormState } from './use-staff-consumption-form';

interface StaffConsumptionFormProps {
  cash: CashApi;
  day: CashDay;
  editing: StaffConsumption | null;
  onSaved(): void;
  onCancelEdit(): void;
}

const NAMES_LIST_ID = 'staff-consumer-names';

/** Os atalhos da comanda que valem aqui: salvar e o painel de adicionais (não há tipo nem pagamento). */
function shortcutHandler(
  shortcuts: CashShortcuts,
  form: StaffConsumptionFormState,
  panel: AddonPanelState,
) {
  return (event: KeyboardEvent<HTMLFormElement>) => {
    const save = matchesShortcut(event, shortcuts.save);
    const addons = matchesShortcut(event, shortcuts.addons);
    if (!save && !addons) return;
    event.preventDefault();
    event.stopPropagation();
    if (save) void form.submit();
    else panel.openLast(form.items.lines);
  };
}

/** O Enter no "Para quem" vai ao Qtd, como o Enter dos campos da entrega no pedido. */
function focusQuantityOnEnter(
  event: KeyboardEvent<HTMLInputElement>,
  quantityRef: RefObject<HTMLInputElement | null>,
): void {
  if (event.key !== 'Enter' || event.ctrlKey || event.shiftKey) return;
  event.preventDefault();
  quantityRef.current?.focus();
}

function FormMessages({ form }: { form: StaffConsumptionFormState }) {
  return (
    <>
      {form.notice && (
        <p className="form-notice" role="status">
          {form.notice}
        </p>
      )}
      {form.error && (
        <p className="form-error" role="alert">
          {form.error}
        </p>
      )}
    </>
  );
}

function FormActions({
  form,
  editing,
  onCancelEdit,
}: {
  form: StaffConsumptionFormState;
  editing: boolean;
  onCancelEdit(): void;
}) {
  const shortcut = useCashShortcuts().save;
  return (
    <div className="order-form-actions">
      <button
        type="submit"
        className="button"
        disabled={form.saving}
        aria-busy={form.saving}
      >
        <UtensilsCrossed aria-hidden />
        Salvar consumo
        <kbd aria-hidden className="kbd-hint">
          {shortcut}
        </kbd>
      </button>
      {editing && (
        <button
          type="button"
          className="button button-secondary"
          onClick={onCancelEdit}
        >
          Cancelar edição
        </button>
      )}
    </div>
  );
}

function FormHead({
  editing,
  autoPrint,
  onAutoPrint,
}: {
  editing: StaffConsumption | null;
  autoPrint: boolean;
  onAutoPrint(on: boolean): void;
}) {
  return (
    <div className="order-form-head" data-editing={editing ? true : undefined}>
      <h2>
        {editing
          ? `Editando o consumo de ${editing.consumerName}`
          : 'Novo consumo'}
      </h2>
      <SwitchField
        label="Imprimir ao salvar"
        checked={autoPrint}
        onChange={onAutoPrint}
        Icon={Printer}
      />
    </div>
  );
}

/** Os itens com o teclado da comanda (Qtd → Item); Enter com os dois vazios salva. */
function ConsumptionItems({
  setup,
  menu,
}: {
  setup: ConsumptionFormSetup;
  menu: CashDay['menu'];
}) {
  const { form, panel, refs } = setup;
  return (
    <>
      <OrderItemField
        items={form.items}
        quantityRef={refs.quantity}
        inputRef={refs.item}
        onDone={() => void form.submit()}
      />
      <OrderLines
        items={form.items}
        menu={menu}
        panel={panel}
        saved={form.savedLines}
        prices={false}
      />
    </>
  );
}

interface ConsumerNameFieldProps {
  form: StaffConsumptionFormState;
  /** Nomes já usados no "Para quem": as sugestões do campo. */
  names: string[];
  nameRef: RefObject<HTMLInputElement | null>;
  quantityRef: RefObject<HTMLInputElement | null>;
}

function ConsumerNameField({
  form,
  names,
  nameRef,
  quantityRef,
}: ConsumerNameFieldProps) {
  return (
    <>
      <TextField
        label="Para quem"
        ref={nameRef}
        list={NAMES_LIST_ID}
        autoComplete="off"
        maxLength={40}
        placeholder="Motoboy, Equipe…"
        value={form.consumerName}
        onChange={form.setConsumerName}
        onKeyDown={(event) => focusQuantityOnEnter(event, quantityRef)}
      />
      <datalist id={NAMES_LIST_ID}>
        {names.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
    </>
  );
}

/**
 * Lançamento do consumo interno (2026-10-23): para quem e os itens, com o mesmo teclado da
 * comanda do pedido (Qtd → Item, "+bacon", "/obs", F4), sem pagamento e sem preços. Enter com o
 * Qtd e o Item vazios salva.
 */
export function StaffConsumptionForm({
  cash,
  day,
  editing,
  onSaved,
  onCancelEdit,
}: StaffConsumptionFormProps) {
  const setup = useConsumptionFormSetup({ cash, day, editing, onSaved });
  const { form, panel, refs } = setup;
  const shortcuts = useCashShortcuts();
  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void form.submit();
  };
  return (
    <form
      className="card order-form"
      onSubmit={handleSubmit}
      onKeyDownCapture={shortcutHandler(shortcuts, form, panel)}
    >
      <FormHead
        editing={editing}
        autoPrint={setup.autoPrint}
        onAutoPrint={setup.setAutoPrint}
      />
      <ConsumerNameField
        form={form}
        names={day.consumerNames}
        nameRef={refs.name}
        quantityRef={refs.quantity}
      />
      <ConsumptionItems setup={setup} menu={day.menu} />
      <FormMessages form={form} />
      <FormActions
        form={form}
        editing={editing !== null}
        onCancelEdit={onCancelEdit}
      />
    </form>
  );
}
