import type { CategoryInput, ProductApi } from '../api/product-api';
import type { ProductCategory } from '../api/types';
import { moveCategory } from './category-list';
import {
  parseCategoryForm,
  percentFieldText,
  type CategoryFormText,
} from './category-pv-values';
import { useRowAction, type RowContext, type RunRow } from './use-row-action';
import { useFormText, useRowEdit, type RowEditState } from './use-row-edit';

type CategorySaver = Pick<ProductApi, 'updateCategory' | 'reorderCategories'>;

const EMPTY_CATEGORY_TEXT: CategoryFormText = {
  name: '',
  fixedCost: '',
  profit: '',
};

function categoryTextOf(category: ProductCategory): CategoryFormText {
  return {
    name: category.name,
    fixedCost: percentFieldText(category.fixedCostPercent),
    profit: percentFieldText(category.profitPercent),
  };
}

export interface CategoryEditArgs {
  category: ProductCategory;
  all: ProductCategory[];
  products: CategorySaver;
  context: RowContext;
}

export interface CategoryEditState extends RowEditState<CategoryFormText> {
  /** Subir/descer a categoria no cardápio; null na ponta. */
  move(direction: -1 | 1): (() => void) | null;
  toggleActive(): Promise<void>;
}

/** Subir/descer e ativar/desativar: gravam na hora, sem abrir a edição. */
function categoryRowKeys(args: CategoryEditArgs, run: RunRow) {
  const { category, all, products } = args;
  const toggle = { name: category.name, active: !category.active };
  return {
    move: (direction: -1 | 1) => {
      const ids = moveCategory(all, category.id, direction);
      if (!ids) return null;
      return () => void run(() => products.reorderCategories(ids));
    },
    toggleActive: async () => {
      await run(() => products.updateCategory(category.id, toggle));
    },
  };
}

/** Grava o nome e o PV digitados mantendo o ativo; devolve se deu certo. */
async function saveCategoryText(
  args: CategoryEditArgs,
  text: CategoryFormText,
  run: RunRow,
): Promise<boolean> {
  const { category, products, context } = args;
  const parsed = parseCategoryForm(text);
  if (!parsed.ok) {
    context.onError(parsed.error);
    return false;
  }
  const { name, fixedCostPercent, profitPercent } = parsed.value;
  const input = {
    name,
    active: category.active,
    fixedCostPercent,
    profitPercent,
  };
  return run(() => products.updateCategory(category.id, input));
}

/**
 * Uma linha de Cadastros → Categorias: editar nome e PV, ordenar e ativar/desativar.
 *
 * @example const edit = useCategoryEdit({ category, all, products, context }); edit.move(-1)?.();
 */
export function useCategoryEdit(args: CategoryEditArgs): CategoryEditState {
  const { row, run } = useRowEdit(
    () => categoryTextOf(args.category),
    args.context,
    (text, runRow) => saveCategoryText(args, text, runRow),
  );
  return { ...row, ...categoryRowKeys(args, run) };
}

/**
 * O formulário "Nova categoria": depois de criar, limpa os campos e chama `onCreated`.
 *
 * @example const form = useNewCategory(context, products.createCategory, focusName);
 */
export function useNewCategory(
  context: RowContext,
  create: (input: CategoryInput) => Promise<unknown>,
  onCreated: () => void,
) {
  const { text, setText, replace } = useFormText(() => EMPTY_CATEGORY_TEXT);
  const { busy, run } = useRowAction(context);
  const submit = async () => {
    const parsed = parseCategoryForm(text);
    if (!parsed.ok) return context.onError(parsed.error);
    if (!(await run(() => create(parsed.value)))) return;
    replace(EMPTY_CATEGORY_TEXT);
    onCreated();
  };
  return { text, setText, busy, submit };
}
