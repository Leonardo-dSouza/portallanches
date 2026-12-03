import { useState } from 'react';
import type { CostSheetView, PricingCategory } from '../api/cost-types';
import { CategoryCostTab } from './CategoryCostTab';
import { belowTargetCount } from './status-filter';
import type { CostDraft } from './use-cost-draft';

interface MenuCostTabProps {
  view: CostSheetView;
  draft: CostDraft;
}

function productCountLabel(count: number): string {
  return `${count} ${count === 1 ? 'lanche' : 'lanches'}`;
}

interface CategoryNavButtonProps {
  category: PricingCategory;
  view: CostSheetView;
  active: boolean;
  onSelect(id: number): void;
}

function CategoryNavButton({
  category,
  view,
  active,
  onSelect,
}: CategoryNavButtonProps) {
  const products = view.products.filter((p) => p.categoryId === category.id);
  const below = belowTargetCount(view, category.id);
  return (
    <button
      type="button"
      aria-current={active ? 'true' : undefined}
      onClick={() => onSelect(category.id)}
    >
      <span className="cost-menu-nav-name">{category.name}</span>
      <span className="cost-menu-nav-count">
        {productCountLabel(products.length)}
      </span>
      {below !== undefined && (
        <span
          className="cost-menu-nav-below"
          aria-label={`${below} abaixo da meta`}
        >
          {below}
        </span>
      )}
    </button>
  );
}

/**
 * Aba Cardápio de Custos (2026-12-02): as categorias numa lista ao lado, no lugar de uma aba
 * para cada uma (15 abas numa linha cortavam no fim). A categoria escolhida abre à direita.
 *
 * @example <MenuCostTab view={view} draft={draft} />
 */
export function MenuCostTab({ view, draft }: MenuCostTabProps) {
  const { categories } = view.snapshot;
  const [activeId, setActiveId] = useState(categories[0]?.id);
  const current = categories.find((c) => c.id === activeId) ?? categories[0];
  if (!current) {
    return <p className="page-message">Nenhuma categoria no cardápio.</p>;
  }
  return (
    <div className="cost-menu">
      <nav className="cost-menu-nav" aria-label="Categorias do cardápio">
        {categories.map((category) => (
          <CategoryNavButton
            key={category.id}
            category={category}
            view={view}
            active={category.id === current.id}
            onSelect={setActiveId}
          />
        ))}
      </nav>
      <div className="cost-menu-panel">
        <CategoryCostTab
          key={current.id}
          category={current}
          view={view}
          draft={draft}
        />
      </div>
    </div>
  );
}
