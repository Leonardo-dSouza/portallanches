import { isArtisanal } from '../artisanal';

interface CategoryColumnProps {
  categories: string[];
  active: string;
  onSelect(category: string): void;
}

/** @example <CategoryColumn categories={['Tradicional']} active="Tradicional" onSelect={pick} /> */
export function CategoryColumn(props: CategoryColumnProps) {
  const { categories, active, onSelect } = props;
  return (
    <div className="desk-categories" role="group" aria-label="Categorias">
      {categories.map((category) => (
        <button
          key={category}
          type="button"
          aria-pressed={category === active}
          data-artisanal={isArtisanal(category) || undefined}
          onClick={() => onSelect(category)}
        >
          {category}
        </button>
      ))}
    </div>
  );
}
