import { useMemo, useState } from 'react';
import type {
  CostSheetView,
  CostSupply,
  SupplyRecipe,
} from '../api/cost-types';
import { Dialog } from '../components/Dialog';
import {
  eligibleSuppliesFor,
  resolveVisibleRecipes,
} from './production-recipes';
import { RecipeCard } from './RecipeCard';
import type { CostDraft } from './use-cost-draft';
import { usePendingRecipes } from './use-pending-recipes';

export interface ProductionTabProps {
  view: CostSheetView;
  draft: CostDraft;
}

interface NewRecipeModalProps {
  supplies: CostSupply[];
  onSelect(supplyId: number): void;
  onClose(): void;
}

function NewRecipeModal({ supplies, onSelect, onClose }: NewRecipeModalProps) {
  return (
    <Dialog title="Nova ficha de produção" onClose={onClose}>
      <p className="hint mb-3">
        Escolha o insumo artesanal que será produzido na casa:
      </p>
      <ul className="max-h-60 overflow-y-auto divide-y divide-line text-sm mb-4">
        {supplies.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              className="w-full text-left p-2 hover:bg-sunken rounded flex justify-between"
              onClick={() => onSelect(s.id)}
            >
              <span>{s.name}</span>
              <span className="text-muted text-xs">{s.countUnit}</span>
            </button>
          </li>
        ))}
        {supplies.length === 0 && (
          <li className="p-3 text-muted text-sm text-center">
            Nenhum insumo disponível para criar ficha.
          </li>
        )}
      </ul>
      <footer className="dialog-actions">
        <button
          type="button"
          className="button button-secondary"
          onClick={onClose}
        >
          Cancelar
        </button>
      </footer>
    </Dialog>
  );
}

/**
 * Produção vazia: o que é a ficha, com o hambúrguer artesanal da planilha como exemplo, e a tecla
 * para criar a primeira (2026-11-18).
 */
function EmptyProduction({ onCreate }: { onCreate(): void }) {
  return (
    <section className="card production-empty">
      <h2>Nenhuma ficha de produção ainda</h2>
      <p>
        Ficha de produção é para o que a casa faz: hambúrguer artesanal, molho
        verde, vinagrete. Você diz os ingredientes e quanto a receita rende, e o
        sistema calcula o custo de cada unidade. Esse custo entra nos lanches
        que usam o item.
      </p>
      <p className="production-example">
        <span>Exemplo da planilha:</span>
        <span>ingredientes R$ 173,42</span>
        <span aria-hidden="true">÷</span>
        <span>rende 28 un</span>
        <span aria-hidden="true">=</span>
        <strong>R$ 6,19 por hambúrguer de 150 g</strong>
      </p>
      <button type="button" className="button" onClick={onCreate}>
        Criar a primeira ficha
      </button>
    </section>
  );
}

interface RecipeGridProps {
  view: CostSheetView;
  sheet: CostSheetView | null;
  recipes: SupplyRecipe[];
  cardDraft: ReturnType<typeof usePendingRecipes>['cardDraft'];
  onNew(): void;
}

function RecipeGrid({
  view,
  sheet,
  recipes,
  cardDraft,
  onNew,
}: RecipeGridProps) {
  return (
    <>
      <div className="flex justify-between items-center">
        <p className="text-muted text-sm">
          Fichas de produção: o que a casa faz vira um insumo com custo
          calculado.
        </p>
        <button type="button" className="button button-sm" onClick={onNew}>
          Nova ficha
        </button>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {recipes.map((recipe) => (
          <RecipeCard
            key={recipe.supplyId}
            recipe={recipe}
            view={view}
            sheet={sheet}
            allRecipes={recipes}
            draft={cardDraft}
          />
        ))}
      </div>
    </>
  );
}

/** As fichas na tela e os insumos que ainda podem ganhar ficha. */
function useVisibleRecipes(
  view: CostSheetView,
  draft: CostDraft,
  pending: SupplyRecipe[],
) {
  const { recipes: draftRecipes, removedRecipeSupplyIds } = draft.changes;
  const visibleRecipes = useMemo(
    () =>
      resolveVisibleRecipes(
        view.snapshot.recipes,
        draftRecipes,
        removedRecipeSupplyIds,
        pending,
      ),
    [view.snapshot.recipes, draftRecipes, removedRecipeSupplyIds, pending],
  );
  const eligibleSupplies = useMemo(
    () => eligibleSuppliesFor(view.snapshot.supplies, visibleRecipes),
    [view.snapshot.supplies, visibleRecipes],
  );
  return { visibleRecipes, eligibleSupplies };
}

/**
 * Aba de Produção: grade de fichas técnicas de insumos artesanais com rendimento e ingredientes.
 *
 * @example <ProductionTab view={view} draft={draft} />
 */
export function ProductionTab({ view, draft }: ProductionTabProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const recipes = usePendingRecipes(draft);
  const { visibleRecipes, eligibleSupplies } = useVisibleRecipes(
    view,
    draft,
    recipes.pending,
  );
  const startRecipe = (supplyId: number) => {
    recipes.start(supplyId);
    setModalOpen(false);
  };
  return (
    <div className="flex flex-col gap-4">
      {visibleRecipes.length === 0 ? (
        <EmptyProduction onCreate={() => setModalOpen(true)} />
      ) : (
        <RecipeGrid
          view={view}
          sheet={draft.sheet}
          recipes={visibleRecipes}
          cardDraft={recipes.cardDraft}
          onNew={() => setModalOpen(true)}
        />
      )}
      <p className="text-muted text-sm">
        Produzir não baixa estoque: a ficha só calcula o custo.
      </p>
      {modalOpen && (
        <NewRecipeModal
          supplies={eligibleSupplies}
          onSelect={startRecipe}
          onClose={() => setModalOpen(false)}
        />
      )}
    </div>
  );
}
