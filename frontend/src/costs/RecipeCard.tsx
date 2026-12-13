import { useMemo, useState } from 'react';
import type { CostSheetView, SupplyRecipe } from '../api/cost-types';
import { formatMoney } from '../api/money';
import { formatQuantity } from '../api/quantity';
import { Dialog } from '../components/Dialog';
import { IngredientRows } from './IngredientRows';
import {
  computeRecipeTotal,
  formatTwoDecimals,
  recipeCardFacts,
  type RecipeCardFacts,
} from './recipe-card-values';
import type { CostDraft } from './use-cost-draft';
import { useRecipeYield } from './use-recipe-yield';

export interface RecipeCardProps {
  recipe: SupplyRecipe;
  view: CostSheetView;
  sheet?: CostSheetView | null;
  allRecipes: SupplyRecipe[];
  draft: Pick<CostDraft, 'setRecipe' | 'removeRecipe'>;
}

interface RemoveConfirmDialogProps {
  supplyName: string;
  onConfirm(): void;
  onClose(): void;
}

function RemoveConfirmDialog({
  supplyName,
  onConfirm,
  onClose,
}: RemoveConfirmDialogProps) {
  return (
    <Dialog title="Tirar ficha de produção?" onClose={onClose}>
      <p className="hint mb-4">
        O custo de {supplyName} fica parado no último valor e passa a ser
        digitado como preço base.
      </p>
      <footer className="dialog-actions">
        <button
          type="button"
          className="button button-secondary"
          onClick={onClose}
        >
          Cancelar
        </button>
        <button
          type="button"
          className="button button-danger"
          onClick={onConfirm}
        >
          Confirmar remoção
        </button>
      </footer>
    </Dialog>
  );
}

interface RecipeCardPart {
  recipe: SupplyRecipe;
  facts: RecipeCardFacts;
}

function YieldField({
  recipe,
  facts,
  setRecipe,
}: RecipeCardPart & { setRecipe(recipe: SupplyRecipe): void }) {
  const yieldInput = useRecipeYield(recipe, setRecipe);
  return (
    <div className="flex items-center gap-2 text-sm text-muted">
      <label htmlFor={`yield-${recipe.supplyId}`}>Rende</label>
      <input
        id={`yield-${recipe.supplyId}`}
        className={`cell ${yieldInput.invalid ? 'border-danger bg-danger-soft' : ''}`}
        aria-label={`Rendimento de ${facts.supplyName}`}
        aria-invalid={yieldInput.invalid}
        value={yieldInput.typed}
        onChange={(e) => yieldInput.change(e.target.value)}
      />
      <span>{facts.countUnit}</span>
    </div>
  );
}

/** Ingredientes ÷ rendimento = custo por unidade (riscado o gravado, quando o rascunho mudou). */
function RecipeCostLine({
  recipe,
  facts,
  total,
}: RecipeCardPart & { total: string }) {
  return (
    <div className="flex justify-between items-baseline gap-2 pt-2 border-t border-line text-sm">
      <span className="text-muted text-xs">
        Ingredientes {formatMoney(total)} ÷ rende{' '}
        {formatQuantity(recipe.yieldQuantity)} {facts.countUnit} =
      </span>
      <div className="flex items-baseline gap-1">
        {facts.recordedUnitCost && (
          <span className="line-through text-muted text-xs">
            {formatTwoDecimals(facts.recordedUnitCost)}
          </span>
        )}
        <span className="font-display text-xl font-bold">
          {facts.unitCost ? formatTwoDecimals(facts.unitCost) : '—'}
        </span>
        <span className="text-muted text-xs">por {facts.countUnit}</span>
        {facts.isIncomplete && (
          <span className="tag tag-danger ml-2">incompleto</span>
        )}
      </div>
    </div>
  );
}

/** "Tirar ficha" pede confirmação antes de tirar a ficha do rascunho. */
function RemoveRecipeKey({
  supplyName,
  onRemove,
}: {
  supplyName: string;
  onRemove(): void;
}) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  return (
    <>
      <footer className="flex justify-end pt-2">
        <button
          type="button"
          className="button button-secondary button-sm"
          onClick={() => setConfirmOpen(true)}
        >
          Tirar ficha
        </button>
      </footer>
      {confirmOpen && (
        <RemoveConfirmDialog
          supplyName={supplyName}
          onConfirm={() => {
            onRemove();
            setConfirmOpen(false);
          }}
          onClose={() => setConfirmOpen(false)}
        />
      )}
    </>
  );
}

/**
 * Cartão de ficha de produção com rendimento, editor de ingredientes e custo derivado.
 *
 * @example <RecipeCard recipe={recipe} view={view} allRecipes={recipes} draft={draft} />
 */
export function RecipeCard({
  recipe,
  view,
  sheet,
  allRecipes,
  draft,
}: RecipeCardProps) {
  const facts = recipeCardFacts(recipe, view, sheet);
  const totalReceita = useMemo(
    () => computeRecipeTotal(recipe.items, view.snapshot.supplies),
    [recipe.items, view.snapshot.supplies],
  );
  const excludedIds = useMemo(
    () => [recipe.supplyId, ...allRecipes.map((r) => r.supplyId)],
    [recipe.supplyId, allRecipes],
  );
  return (
    <section
      className="card p-4 flex flex-col gap-3"
      aria-label={`Ficha de ${facts.supplyName}`}
    >
      <header className="flex justify-between items-baseline gap-2">
        <h2 className="font-display text-lg font-bold">{facts.supplyName}</h2>
        <span className="text-muted text-xs">{facts.usageText}</span>
      </header>
      <YieldField recipe={recipe} facts={facts} setRecipe={draft.setRecipe} />
      <IngredientRows
        items={recipe.items}
        supplies={view.snapshot.supplies}
        excludedSupplyIds={excludedIds}
        onChange={(items) => draft.setRecipe({ ...recipe, items })}
        addLabel="+ Ingrediente"
      />
      <RecipeCostLine recipe={recipe} facts={facts} total={totalReceita} />
      <RemoveRecipeKey
        supplyName={facts.supplyName}
        onRemove={() => draft.removeRecipe(recipe.supplyId)}
      />
    </section>
  );
}
