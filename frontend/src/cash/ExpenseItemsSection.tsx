import { CopyPlus, Plus, X } from 'lucide-react';
import { useId } from 'react';
import { formatQuantity } from '../api/quantity';
import type { Supply } from '../api/types';
import { OptionalDateField } from '../calendar/OptionalDateField';
import { SelectField } from '../components/SelectField';
import { TextField } from '../components/TextField';
import { formatDayMonth } from '../history/date-keys';
import { priceReviewHint } from './price-review-hint';
import {
  emptyExpenseItemDraft,
  findActiveSupply,
  type ExpenseItemDraft,
} from './expense-form-values';

interface ExpenseItemsSectionProps {
  items: ExpenseItemDraft[];
  supplies: Supply[];
  isAdmin: boolean;
  isEditing: boolean;
  isLive: boolean;
  businessDate: string;
  today: string;
  onChange(items: ExpenseItemDraft[]): void;
  /** Valor digitado do gasto: o admin vê se a soma das linhas bate (2026-12-04). */
  totalAmount?: string;
}

function updateAt(
  items: ExpenseItemDraft[],
  index: number,
  patch: Partial<ExpenseItemDraft>,
): ExpenseItemDraft[] {
  return items.map((item, idx) =>
    idx === index ? { ...item, ...patch } : item,
  );
}

function packageOptionsOf(supply: Supply | undefined) {
  const unit = supply?.countUnit ?? 'un';
  if (!supply) return [{ value: '', label: unit }];
  return [
    { value: '', label: unit },
    ...supply.packages.map((pack) => ({
      value: pack.name,
      label: `${pack.name} (${formatQuantity(pack.quantity)} ${unit})`,
    })),
  ];
}

function ReadOnlyItemRow({
  row,
  isAdmin,
  supplies,
  onAmountChange,
}: {
  row: ExpenseItemDraft;
  isAdmin: boolean;
  supplies: readonly Supply[];
  onAmountChange(value: string): void;
}) {
  const supply = supplies.find((s) => s.id === row.supplyId);
  const unit = row.packageName || supply?.countUnit || '';
  return (
    <div
      className="expense-item-row expense-item-readonly"
      data-testid="expense-item-row"
    >
      <div className="expense-item-summary">
        <strong>{row.supplyQuery}</strong>
        <span>
          {`${row.typedAmount} ${unit}`}
          {row.expiresOn ? ` · vence ${formatDayMonth(row.expiresOn)}` : ''}
        </span>
        {row.enterStock && <span className="tag">No estoque</span>}
      </div>
      {isAdmin && (
        <TextField
          label="Valor do item"
          inputMode="decimal"
          value={row.amount}
          onChange={onAmountChange}
        />
      )}
    </div>
  );
}

interface EditableItemRowProps {
  row: ExpenseItemDraft;
  index: number;
  datalistId: string;
  supplies: readonly Supply[];
  isAdmin: boolean;
  isEditing: boolean;
  isLive: boolean;
  today: string;
  onPatch(patch: Partial<ExpenseItemDraft>): void;
  onDuplicate(): void;
  onRemove(): void;
}

function EditableItemRow({
  row,
  index,
  datalistId,
  supplies,
  isAdmin,
  isEditing,
  isLive,
  today,
  onPatch,
  onDuplicate,
  onRemove,
}: EditableItemRowProps) {
  const supply =
    (row.supplyId !== null
      ? supplies.find((s) => s.id === row.supplyId)
      : undefined) ?? findActiveSupply(supplies, row.supplyQuery);
  const handleSupplyChange = (typed: string) => {
    const matched = findActiveSupply(supplies, typed);
    const keepPack =
      matched && matched.packages.some((p) => p.name === row.packageName);
    onPatch({
      supplyQuery: typed,
      supplyId: matched?.id ?? null,
      packageName: keepPack ? row.packageName : '',
      ...(matched && !matched.deductOnSale
        ? { expiresOn: '', enterStock: false }
        : matched && row.supplyId === null
          ? { enterStock: isLive }
          : {}),
    });
  };
  return (
    <div className="expense-item-row" data-testid="expense-item-row">
      <div className="expense-item-main">
        <TextField
          label="Insumo"
          list={datalistId}
          value={row.supplyQuery}
          onChange={handleSupplyChange}
        />
        <TextField
          label="Quantidade"
          inputMode="decimal"
          value={row.typedAmount}
          onChange={(value) => onPatch({ typedAmount: value })}
        />
        <SelectField
          label="em"
          value={row.packageName}
          // A unidade base já é a opção de valor '' (packageOptionsOf); um "Selecione…" extra
          // ganhava dela e escondia o "un" (print do dono, 2026-12-11).
          emptyLabel={null}
          options={packageOptionsOf(supply)}
          onChange={(value) => onPatch({ packageName: value })}
        />
        <button
          type="button"
          className="button-ghost button-sm button-danger"
          aria-label={`Remover item ${index + 1}`}
          onClick={onRemove}
        >
          <X aria-hidden />
        </button>
      </div>
      {supply?.deductOnSale && (
        <div className="expense-item-stock">
          <OptionalDateField
            label="Vence (opcional)"
            emptyText="Sem validade"
            value={row.expiresOn}
            today={today}
            onChange={(date) => onPatch({ expiresOn: date })}
          />
          <label className="expense-item-check">
            <input
              type="checkbox"
              checked={row.enterStock}
              onChange={(event) =>
                onPatch({ enterStock: event.target.checked })
              }
            />
            Entra no estoque
          </label>
          <button
            type="button"
            className="button-ghost button-sm"
            onClick={onDuplicate}
          >
            <CopyPlus aria-hidden />+ outra validade
          </button>
        </div>
      )}
      {isAdmin && isEditing && (
        <TextField
          label="Valor do item"
          inputMode="decimal"
          value={row.amount}
          onChange={(value) => onPatch({ amount: value })}
        />
      )}
    </div>
  );
}

function PriceReviewNotice({
  items,
  totalAmount,
}: {
  items: readonly ExpenseItemDraft[];
  totalAmount: string;
}) {
  const hint = priceReviewHint(
    items.map((i) => i.amount),
    totalAmount,
  );
  if (!hint) return null;
  return (
    <p className="form-notice" role="status">
      <span className="tag" data-tone="warning">
        Preço a conferir
      </span>{' '}
      {hint}
    </p>
  );
}

/**
 * Seção "Itens (opcional)" para gastos sem nota: busca insumos ativos, converte por
 * embalagem, permite múltiplas validades e trava a estrutura quando algum item já entrou
 * no estoque (o admin ainda edita os valores das linhas).
 */
export function ExpenseItemsSection({
  items,
  supplies,
  isAdmin,
  isEditing,
  isLive,
  businessDate,
  today,
  onChange,
  totalAmount = '',
}: ExpenseItemsSectionProps) {
  const datalistId = useId();
  const activeSupplies = supplies.filter((s) => s.active);
  const hasEnteredStock = items.some((i) => i.lockedStock);

  const duplicateRow = (index: number) => {
    const source = items[index];
    const copy: ExpenseItemDraft = {
      ...source,
      typedAmount: '',
      expiresOn: '',
      amount: '',
      lockedStock: false,
    };
    onChange([...items.slice(0, index + 1), copy, ...items.slice(index + 1)]);
  };

  return (
    <fieldset className="expense-items-section">
      <legend>Itens (opcional)</legend>
      {isAdmin && isEditing && (
        <PriceReviewNotice items={items} totalAmount={totalAmount} />
      )}
      <datalist id={datalistId}>
        {activeSupplies.map((supply) => (
          <option key={supply.id} value={supply.name} />
        ))}
      </datalist>
      {hasEnteredStock && (
        <p className="hint">
          Itens com entrada no estoque ficam só leitura. Para mudar saldo, use o
          Estoque.
        </p>
      )}
      {!isLive && !hasEnteredStock && items.length > 0 && (
        <p className="hint">
          {`Gasto de ${formatDayMonth(businessDate)}: a mercadoria já está no estoque? Marque para somar agora.`}
        </p>
      )}
      {items.map((row, index) =>
        hasEnteredStock ? (
          <ReadOnlyItemRow
            key={index}
            row={row}
            isAdmin={isAdmin}
            supplies={supplies}
            onAmountChange={(value) =>
              onChange(updateAt(items, index, { amount: value }))
            }
          />
        ) : (
          <EditableItemRow
            key={index}
            row={row}
            index={index}
            datalistId={datalistId}
            supplies={activeSupplies}
            isAdmin={isAdmin}
            isEditing={isEditing}
            isLive={isLive}
            today={today}
            onPatch={(patch) => onChange(updateAt(items, index, patch))}
            onDuplicate={() => duplicateRow(index)}
            onRemove={() => onChange(items.filter((_, idx) => idx !== index))}
          />
        ),
      )}
      {!hasEnteredStock && (
        <button
          type="button"
          className="button button-secondary button-sm"
          onClick={() => onChange([...items, emptyExpenseItemDraft(isLive)])}
        >
          <Plus aria-hidden />
          Adicionar item
        </button>
      )}
    </fieldset>
  );
}
