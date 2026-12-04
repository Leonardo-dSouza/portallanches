import { Check, Plus } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useApi } from '../api/api-context';
import type { CashApi } from '../api/cash-api';
import { createInvoiceApi } from '../api/invoice-api';
import type {
  InvoicePreview,
  InvoiceStockCandidate,
} from '../api/invoice-types';
import { formatQuantity } from '../api/quantity';
import { createSupplyApi } from '../api/supply-api';
import type { Expense, InvoiceStockChoice, Supply } from '../api/types';
import { useAuth } from '../auth/auth-context';
import { TextField } from '../components/TextField';
import type { OutsideMarks } from '../purchases/outside-items';
import {
  amountHint,
  invoiceCardOf,
  invoiceFields,
  outsideCentsOf,
} from './expense-invoice-draft';
import type { ExpenseRequest } from './expense-form-values';
import {
  ExpenseInvoiceSection,
  type InvoiceStockChoiceState,
  type InvoiceStockMap,
} from './ExpenseInvoiceSection';
import { ExpenseItemsSection } from './ExpenseItemsSection';
import {
  ExpenseStockConfirm,
  type StockConfirmEntry,
} from './ExpenseStockConfirm';
import type { CashDay } from './use-cash-day';
import { useExpenseForm } from './use-expense-form';
import { useInvoiceReader } from './use-invoice-reader';
import {
  canEnterKeptInvoice,
  stockCandidatesOf,
  useKeptInvoiceStock,
} from './kept-invoice-stock';

interface ExpenseFormProps {
  cash: CashApi;
  day: CashDay;
  editing: Expense | null;
  isLive?: boolean;
  today?: string;
  onSaved(): void;
  onCancelEdit(): void;
}

function useActiveSupplies() {
  const api = useApi();
  const [supplies, setSupplies] = useState<Supply[]>([]);
  useEffect(() => {
    let current = true;
    createSupplyApi(api)
      .listSupplies()
      .then(
        (list) => {
          if (current) setSupplies(list.filter((s) => s.active));
        },
        () => {
          // Sem lista de insumos (ex.: teste isolado sem rota), o restante do formulário segue utilizável.
        },
      );
    return () => {
      current = false;
    };
  }, [api]);
  return supplies;
}

function initialInvoiceStockMap(
  candidates: readonly InvoiceStockCandidate[],
  defaultChecked: boolean,
): InvoiceStockMap {
  const map: InvoiceStockMap = {};
  for (const candidate of candidates) {
    map[candidate.position] = { checked: defaultChecked, expiresOn: '' };
  }
  return map;
}

function selectedInvoiceStock(
  eligible: InvoiceStockCandidate[],
  choices: InvoiceStockMap,
  defaultChecked: boolean,
): {
  invoiceStock?: InvoiceStockChoice[];
  confirmEntries: StockConfirmEntry[];
} {
  const chosen = eligible.filter(
    (c) => (choices[c.position]?.checked ?? defaultChecked) === true,
  );
  if (chosen.length === 0) return { confirmEntries: [] };
  return {
    invoiceStock: chosen.map((c) => ({
      position: c.position,
      expiresOn: choices[c.position]?.expiresOn || null,
    })),
    confirmEntries: chosen.map((c) => ({
      label: `${formatQuantity(c.quantity)} ${c.supplyName}`,
    })),
  };
}

export function ExpenseForm({
  cash,
  day,
  editing,
  isLive = true,
  today,
  onSaved,
  onCancelEdit,
}: ExpenseFormProps) {
  const typeRef = useRef<HTMLInputElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const api = useApi();
  const isAdmin = useAuth().user?.role === 'ADMIN';
  const supplies = useActiveSupplies();
  const invoices = useMemo(() => createInvoiceApi(api), [api]);
  const effectiveToday = today ?? day.closing.businessDate;

  const [stockChoices, setStockChoices] = useState<InvoiceStockMap>({});
  const [pendingConfirm, setPendingConfirm] = useState<{
    request: ExpenseRequest;
    entries: StockConfirmEntry[];
  } | null>(null);

  const form = useExpenseForm({
    focusRef: typeRef,
    cash,
    types: day.expenseTypes,
    supplies,
    isAdmin,
    editing,
    onSaved,
  });
  const onInvoiceRead = (preview: InvoicePreview) => {
    form.fillFromInvoice(preview);
    setStockChoices(
      initialInvoiceStockMap(preview.stockCandidates ?? [], isLive),
    );
    // Lida a nota, o caixa confere o valor e o Enter já salva.
    amountRef.current?.focus();
  };
  const reader = useInvoiceReader({ invoices, editing, onRead: onInvoiceRead });

  const card = invoiceCardOf(reader.draft);
  const hasInvoice = card !== null;
  const keptStock = useKeptInvoiceStock(cash, editing);
  const stockCandidates = stockCandidatesOf(reader.draft, keptStock.candidates);
  const loadKeptStock = async () => {
    const found = await keptStock.load();
    if (found) setStockChoices(initialInvoiceStockMap(found, isLive));
  };

  const commitRequest = async (request: ExpenseRequest) => {
    const saved = await form.commit(request);
    setPendingConfirm(null);
    if (saved) {
      reader.reset();
      setStockChoices({});
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (reader.blockUnreadCode()) return;
    const invoiceStockSelection = selectedInvoiceStock(
      stockCandidates,
      stockChoices,
      isLive,
    );
    const fields = {
      ...invoiceFields(reader.draft),
      ...(invoiceStockSelection.invoiceStock
        ? { invoiceStock: invoiceStockSelection.invoiceStock }
        : {}),
    };
    const prepared = form.prepare(
      fields,
      hasInvoice,
      invoiceStockSelection.confirmEntries,
    );
    if (!prepared) return;
    if (prepared.confirmEntries.length > 0) {
      setPendingConfirm({
        request: prepared.request,
        entries: prepared.confirmEntries,
      });
      return;
    }
    await commitRequest(prepared.request);
  };

  // Marcar um item de fora tira o total dele do Valor; desmarcar devolve (2026-10-25).
  const changeOutside = (marks: OutsideMarks) => {
    form.shiftAmount(outsideCentsOf(reader.draft) - marks.cents);
    reader.setOutside(marks);
  };
  const updateStockChoice = (
    position: number,
    patch: Partial<InvoiceStockChoiceState>,
  ) =>
    setStockChoices((current) => ({
      ...current,
      [position]: {
        ...(current[position] ?? { checked: isLive, expiresOn: '' }),
        ...patch,
      },
    }));

  const hint = card && amountHint(card, form.values.amount);
  return (
    <>
      <form className="card order-form" onSubmit={(e) => void handleSubmit(e)}>
        <h2>{editing ? `Editar gasto #${editing.id}` : 'Novo gasto'}</h2>
        <ExpenseInvoiceSection
          reader={reader}
          onOutsideChange={changeOutside}
          stockChoices={stockChoices}
          onStockChange={updateStockChoice}
          isLive={isLive}
          businessDate={day.closing.businessDate}
          today={effectiveToday}
          stockCandidates={stockCandidates}
          keptStock={
            canEnterKeptInvoice(reader.draft)
              ? {
                  loaded: keptStock.candidates !== null,
                  loading: keptStock.loading,
                  error: keptStock.error,
                  onLoad: () => void loadKeptStock(),
                }
              : undefined
          }
        />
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
        {!hasInvoice && (
          <ExpenseItemsSection
            items={form.items}
            supplies={supplies}
            isAdmin={isAdmin}
            isEditing={editing !== null}
            isLive={isLive}
            businessDate={day.closing.businessDate}
            today={effectiveToday}
            onChange={form.setItems}
            totalAmount={form.values.amount}
          />
        )}
        {form.error && (
          <p className="form-error" role="alert">
            {form.error}
          </p>
        )}
        <button
          className="button"
          type="submit"
          disabled={form.saving}
          aria-busy={form.saving}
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
      </form>
      {pendingConfirm && (
        <ExpenseStockConfirm
          entries={pendingConfirm.entries}
          busy={form.saving}
          onConfirm={() => void commitRequest(pendingConfirm.request)}
          onCancel={() => setPendingConfirm(null)}
        />
      )}
    </>
  );
}
