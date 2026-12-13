import { useMemo, useState } from 'react';
import type { CostSupply, RecipeItem } from '../api/cost-types';
import { formatAmount } from '../api/money';
import {
  addIngredientItem,
  availableSuppliesFor,
  ingredientRowText,
  removeIngredientItem,
  updateIngredientQuantity,
} from './ingredient-items';
import { SupplySearch } from './SupplySearch';
import { useQuantityInput } from './use-quantity-input';

export interface IngredientRowsProps {
  items: RecipeItem[];
  supplies: CostSupply[];
  excludedSupplyIds?: number[];
  onChange(items: RecipeItem[]): void;
  addLabel?: string;
}

interface RowItemProps {
  item: RecipeItem;
  supply: CostSupply | undefined;
  onUpdate(supplyId: number, quantity: string): void;
  onRemove(supplyId: number): void;
}

function RowItem({ item, supply, onUpdate, onRemove }: RowItemProps) {
  const { typed, isInvalid, handleChange } = useQuantityInput(item, onUpdate);
  const { name, unit, unitCostText, subtotal } = ingredientRowText(
    item,
    supply,
  );
  return (
    <tr>
      <td>{name}</td>
      <td className="num">
        <span className="inline-flex items-center gap-1.5 justify-end">
          <input
            className={`cell ${isInvalid ? 'border-danger bg-danger-soft' : ''}`}
            aria-label={`Quantidade de ${name}`}
            aria-invalid={isInvalid}
            value={typed}
            onChange={(e) => handleChange(e.target.value)}
          />
          <span className="text-muted text-xs">{unit}</span>
        </span>
      </td>
      <td className="num">{unitCostText}</td>
      <td className="num">{subtotal ? formatAmount(subtotal) : '—'}</td>
      <td className="text-right">
        <button
          type="button"
          className="button-ghost button-danger button-sm"
          aria-label={`Tirar ${name}`}
          onClick={() => onRemove(item.supplyId)}
        >
          Tirar
        </button>
      </td>
    </tr>
  );
}

function IngredientsTable({
  items,
  supplies,
  onUpdate,
  onRemove,
}: Pick<IngredientRowsProps, 'items' | 'supplies'> &
  Pick<RowItemProps, 'onUpdate' | 'onRemove'>) {
  const supplyMap = useMemo(
    () => new Map(supplies.map((s) => [s.id, s])),
    [supplies],
  );
  return (
    <div className="table-box">
      <table className="table">
        <thead>
          <tr>
            <th>Insumo</th>
            <th className="num">Quantidade</th>
            <th className="num">Custo por unidade</th>
            <th className="num">Subtotal</th>
            <th>
              <span className="sr-only">Ações</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <RowItem
              key={item.supplyId}
              item={item}
              supply={supplyMap.get(item.supplyId)}
              onUpdate={onUpdate}
              onRemove={onRemove}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A tecla de acrescentar abre a busca; escolher ou cancelar volta à tecla. */
function AddIngredient({
  available,
  addLabel,
  onSelect,
}: {
  available: CostSupply[];
  addLabel: string;
  onSelect(supplyId: number): void;
}) {
  const [isSearching, setIsSearching] = useState(false);
  if (isSearching)
    return (
      <SupplySearch
        available={available}
        onSelect={(supplyId) => {
          onSelect(supplyId);
          setIsSearching(false);
        }}
        onCancel={() => setIsSearching(false)}
      />
    );
  return (
    <div>
      <button
        type="button"
        className="button button-secondary button-sm"
        onClick={() => setIsSearching(true)}
      >
        {addLabel}
      </button>
    </div>
  );
}

/**
 * Editor tabular de ingredientes com edição de quantidade, visualização de subtotal e adição via busca.
 *
 * @example <IngredientRows items={items} supplies={supplies} onChange={setItems} />
 */
export function IngredientRows({
  items,
  supplies,
  excludedSupplyIds,
  onChange,
  addLabel = '+ Ingrediente',
}: IngredientRowsProps) {
  const availableSupplies = useMemo(
    () => availableSuppliesFor(supplies, items, excludedSupplyIds),
    [supplies, items, excludedSupplyIds],
  );
  return (
    <div className="flex flex-col gap-2">
      <IngredientsTable
        items={items}
        supplies={supplies}
        onUpdate={(supplyId, quantity) =>
          onChange(updateIngredientQuantity(items, supplyId, quantity))
        }
        onRemove={(supplyId) => onChange(removeIngredientItem(items, supplyId))}
      />
      <AddIngredient
        available={availableSupplies}
        addLabel={addLabel}
        onSelect={(supplyId) => onChange(addIngredientItem(items, supplyId))}
      />
    </div>
  );
}
