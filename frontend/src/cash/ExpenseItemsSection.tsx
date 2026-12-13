import { CopyPlus, Plus, X } from 'lucide-react';
import { useId } from 'react';
import type { Supply } from '../api/types';
import { OptionalDateField } from '../calendar/OptionalDateField';
import { SelectField } from '../components/SelectField';
import { TextField } from '../components/TextField';
import { formatDayMonth } from '../history/date-keys';
import { priceReviewHint } from './price-review-hint';
import {
  emptyExpenseItemDraft,
  type ExpenseItemDraft,
} from './expense-form-values';
import {
  duplicateAt,
  packageOptionsOf,
  removeAt,
  supplyChangePatch,
  supplyOfRow,
  updateAt,
} from './expense-item-rows';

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

/** Insumo, quantidade, embalagem e o remover da linha. */
function EditableItemMain(props: EditableItemRowProps) {
  const { row, onPatch } = props;
  return (
    <div className="expense-item-main">
      <TextField
        label="Insumo"
        list={props.datalistId}
        value={row.supplyQuery}
        onChange={(typed) =>
          onPatch(supplyChangePatch(row, props.supplies, typed, props.isLive))
        }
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
        options={packageOptionsOf(supplyOfRow(row, props.supplies))}
        onChange={(value) => onPatch({ packageName: value })}
      />
      <button
        type="button"
        className="button-ghost button-sm button-danger"
        aria-label={`Remover item ${props.index + 1}`}
        onClick={props.onRemove}
      >
        <X aria-hidden />
      </button>
    </div>
  );
}

/** Validade, "Entra no estoque" e "+ outra validade": só para insumo que baixa na venda. */
function ItemStockFields({
  row,
  today,
  onPatch,
  onDuplicate,
}: EditableItemRowProps) {
  return (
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
          onChange={(event) => onPatch({ enterStock: event.target.checked })}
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
  );
}

function EditableItemRow(props: EditableItemRowProps) {
  const { row, isAdmin, isEditing, onPatch } = props;
  const supply = supplyOfRow(row, props.supplies);
  return (
    <div className="expense-item-row" data-testid="expense-item-row">
      <EditableItemMain {...props} />
      {supply?.deductOnSale && <ItemStockFields {...props} />}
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

function ItemsHints({ items, isLive, businessDate }: ExpenseItemsSectionProps) {
  const hasEnteredStock = items.some((i) => i.lockedStock);
  if (hasEnteredStock)
    return (
      <p className="hint">
        Itens com entrada no estoque ficam só leitura. Para mudar saldo, use o
        Estoque.
      </p>
    );
  if (isLive || items.length === 0) return null;
  return (
    <p className="hint">
      {`Gasto de ${formatDayMonth(businessDate)}: a mercadoria já está no estoque? Marque para somar agora.`}
    </p>
  );
}

/** As linhas: só leitura quando algum item já entrou no estoque, editáveis no resto. */
function ItemRows(props: ExpenseItemsSectionProps & { datalistId: string }) {
  const { items, supplies, onChange } = props;
  const hasEnteredStock = items.some((i) => i.lockedStock);
  return items.map((row, index) =>
    hasEnteredStock ? (
      <ReadOnlyItemRow
        key={index}
        row={row}
        isAdmin={props.isAdmin}
        supplies={supplies}
        onAmountChange={(value) =>
          onChange(updateAt(items, index, { amount: value }))
        }
      />
    ) : (
      <EditableItemRow
        key={index}
        {...props}
        row={row}
        index={index}
        supplies={supplies.filter((s) => s.active)}
        onPatch={(patch) => onChange(updateAt(items, index, patch))}
        onDuplicate={() => onChange(duplicateAt(items, index))}
        onRemove={() => onChange(removeAt(items, index))}
      />
    ),
  );
}

/**
 * Seção "Itens (opcional)" para gastos sem nota: busca insumos ativos, converte por
 * embalagem, permite múltiplas validades e trava a estrutura quando algum item já entrou
 * no estoque (o admin ainda edita os valores das linhas).
 */
export function ExpenseItemsSection(props: ExpenseItemsSectionProps) {
  const { items, supplies, isAdmin, isEditing, isLive, onChange } = props;
  const datalistId = useId();
  const hasEnteredStock = items.some((i) => i.lockedStock);
  return (
    <fieldset className="expense-items-section">
      <legend>Itens (opcional)</legend>
      {isAdmin && isEditing && (
        <PriceReviewNotice
          items={items}
          totalAmount={props.totalAmount ?? ''}
        />
      )}
      <datalist id={datalistId}>
        {supplies
          .filter((s) => s.active)
          .map((supply) => (
            <option key={supply.id} value={supply.name} />
          ))}
      </datalist>
      <ItemsHints {...props} />
      <ItemRows {...props} datalistId={datalistId} />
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
