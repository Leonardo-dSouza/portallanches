import { Check, Plus } from 'lucide-react';
import type { CashApi } from '../api/cash-api';
import type { Expense } from '../api/types';
import { TextField } from '../components/TextField';
import { amountHint, invoiceCardOf } from './expense-invoice-draft';
import { ExpenseInvoiceSection } from './ExpenseInvoiceSection';
import { ExpenseItemsSection } from './ExpenseItemsSection';
import { ExpenseStockConfirm } from './ExpenseStockConfirm';
import type { CashDay } from './use-cash-day';
import { canEnterKeptInvoice } from './kept-invoice-stock';
import { FormError } from '../components/FormError';
import {
  useExpenseFormSetup,
  type ExpenseFormSetup,
} from './use-expense-form-setup';

interface ExpenseFormProps {
  cash: CashApi;
  day: CashDay;
  editing: Expense | null;
  isLive?: boolean;
  today?: string;
  onSaved(): void;
  onCancelEdit(): void;
}

/** O que as partes do formulário leem: o setup e as datas do caixa. */
interface ExpenseFormView {
  setup: ExpenseFormSetup;
  day: CashDay;
  editing: Expense | null;
  isLive: boolean;
  /** Hoje de verdade (o caixa atrasado tem `businessDate` antes dele). */
  today: string;
}

/** A nota fiscal do gasto; o estoque guardado só aparece quando a nota permite buscá-lo. */
function ExpenseFormInvoice({ setup, day, isLive, today }: ExpenseFormView) {
  const { reader, keptStock } = setup;
  return (
    <ExpenseInvoiceSection
      reader={reader}
      onOutsideChange={setup.changeOutside}
      stockChoices={setup.choices.choices}
      onStockChange={setup.choices.update}
      isLive={isLive}
      businessDate={day.closing.businessDate}
      today={today}
      stockCandidates={setup.stockCandidates}
      keptStock={
        canEnterKeptInvoice(reader.draft)
          ? {
              loaded: keptStock.candidates !== null,
              loading: keptStock.loading,
              error: keptStock.error,
              onLoad: () => void setup.loadKeptStock(),
            }
          : undefined
      }
    />
  );
}

function ExpenseFormFields({ setup, day }: ExpenseFormView) {
  const { form, typeRef, amountRef } = setup;
  const card = invoiceCardOf(setup.reader.draft);
  const hint = card && amountHint(card, form.values.amount);
  return (
    <>
      <TextField
        label="Fornecedor ou conta"
        list="expense-types"
        ref={typeRef}
        value={form.values.typeName}
        onChange={(value) => form.setField('typeName', value)}
      />
      <datalist id="expense-types">
        {day.expenseTypes
          .filter((t) => t.active)
          .map((type) => (
            <option key={type.id} value={type.name} />
          ))}
      </datalist>
      {form.newTypeName && (
        <p className="hint">
          Fornecedor ou conta novo: &ldquo;{form.newTypeName}&rdquo; será
          cadastrado.
        </p>
      )}
      <TextField
        label="Valor"
        inputMode="decimal"
        ref={amountRef}
        value={form.values.amount}
        onChange={(value) => form.setField('amount', value)}
      />
      {hint && <p className="hint">{hint}</p>}
      <TextField
        label="Observação (opcional)"
        value={form.values.description}
        onChange={(value) => form.setField('description', value)}
      />
    </>
  );
}

/** Itens do gasto (insumos), só sem nota: com nota os itens vêm dela. */
function ExpenseFormItems({
  setup,
  day,
  editing,
  isLive,
  today,
}: ExpenseFormView) {
  if (invoiceCardOf(setup.reader.draft) !== null) return null;
  return (
    <ExpenseItemsSection
      items={setup.form.items}
      supplies={setup.supplies}
      isAdmin={setup.isAdmin}
      isEditing={editing !== null}
      isLive={isLive}
      businessDate={day.closing.businessDate}
      today={today}
      onChange={setup.form.setItems}
      totalAmount={setup.form.values.amount}
    />
  );
}

function ExpenseFormButtons({
  editing,
  saving,
  onCancelEdit,
}: {
  editing: Expense | null;
  saving: boolean;
  onCancelEdit(): void;
}) {
  return (
    <>
      <button
        className="button"
        type="submit"
        disabled={saving}
        aria-busy={saving}
      >
        {editing ? <Check aria-hidden /> : <Plus aria-hidden />}
        {editing ? 'Salvar alterações' : 'Adicionar gasto'}
      </button>
      {editing && (
        <button
          className="button button-secondary"
          type="button"
          onClick={onCancelEdit}
        >
          Cancelar edição
        </button>
      )}
    </>
  );
}

function PendingStockConfirm({ setup }: { setup: ExpenseFormSetup }) {
  const pending = setup.pendingConfirm;
  if (!pending) return null;
  return (
    <ExpenseStockConfirm
      entries={pending.entries}
      busy={setup.form.saving}
      onConfirm={() => void setup.commit(pending.request)}
      onCancel={() => setup.setPendingConfirm(null)}
    />
  );
}

export function ExpenseForm({
  isLive = true,
  today,
  onCancelEdit,
  ...input
}: ExpenseFormProps) {
  const setup = useExpenseFormSetup({ ...input, isLive });
  const { day, editing } = input;
  const view = { setup, day, editing, isLive };
  const viewToday = { ...view, today: today ?? day.closing.businessDate };
  return (
    <>
      <form
        className="card order-form"
        onSubmit={(event) => {
          event.preventDefault();
          void setup.submit();
        }}
      >
        <h2>{editing ? `Editar gasto #${editing.id}` : 'Novo gasto'}</h2>
        <ExpenseFormInvoice {...viewToday} />
        <ExpenseFormFields {...viewToday} />
        <ExpenseFormItems {...viewToday} />
        <FormError message={setup.form.error} />
        <ExpenseFormButtons
          editing={editing}
          saving={setup.form.saving}
          onCancelEdit={onCancelEdit}
        />
      </form>
      <PendingStockConfirm setup={setup} />
    </>
  );
}
