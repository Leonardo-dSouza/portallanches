import { useRef } from 'react';
import type { CategoryInput, ProductApi } from '../api/product-api';
import type { ProductCategory } from '../api/types';
import { TextField } from '../components/TextField';
import { AddonCategorySelect } from './AddonCategorySelect';
import { CatalogTab } from './CatalogTab';
import { ChoiceCategorySelect } from './ChoiceCategorySelect';
import { ChoiceKeysOrder } from './ChoiceKeysOrder';
import { EntryActions } from './EntryActions';
import { InactiveTag } from './InactiveTag';
import { MoveButtons } from './MoveButtons';
import { formatCategoryPv } from './category-pv-values';
import { inMenuOrder, isChoiceList } from './category-list';
import { NewEntryForm } from './NewEntryForm';
import { useCatalogList } from './use-catalog-list';
import {
  useCategoryEdit,
  useNewCategory,
  type CategoryEditState,
} from './use-category-form';
import type { RowContext } from './use-row-action';

interface CategoryRowProps {
  category: ProductCategory;
  all: ProductCategory[];
  products: ProductApi;
  context: RowContext;
}

/**
 * A escolha obrigatória da categoria (2026-11-08) ou, se ela é a lista de uma escolha (o Pão),
 * a ordem das teclas das opções dela.
 */
function ChoiceCell(props: CategoryRowProps) {
  const { category, all, products, context } = props;
  if (isChoiceList(all, category))
    return (
      <ChoiceKeysOrder
        category={category}
        products={products}
        context={context}
      />
    );
  return <ChoiceCategorySelect {...props} />;
}

interface CategoryPvInputsProps {
  name: string;
  fixedCost: string;
  profit: string;
  onFixedCostChange(value: string): void;
  onProfitChange(value: string): void;
}

interface CategoryCellProps {
  edit: CategoryEditState;
  category: ProductCategory;
}

function CategoryPvInputs(props: CategoryPvInputsProps) {
  return (
    <div className="category-pv-edit">
      <input
        className="cell-input"
        aria-label={`Custo fixo % de ${props.name}`}
        placeholder="Custo fixo %"
        value={props.fixedCost}
        onChange={(event) => props.onFixedCostChange(event.target.value)}
      />
      <input
        className="cell-input"
        aria-label={`Lucro desejado % de ${props.name}`}
        placeholder="Lucro desejado %"
        value={props.profit}
        onChange={(event) => props.onProfitChange(event.target.value)}
      />
    </div>
  );
}

function CategoryNameCell({ edit, category }: CategoryCellProps) {
  if (!edit.editing)
    return (
      <td>
        {category.name}
        <InactiveTag active={category.active} />
      </td>
    );
  return (
    <td>
      <input
        className="cell-input"
        aria-label={`Nome da categoria ${category.name}`}
        value={edit.text.name}
        onChange={(event) => edit.setText('name', event.target.value)}
      />
    </td>
  );
}

function CategoryPvCell({ edit, category }: CategoryCellProps) {
  if (!edit.editing) return <td>{formatCategoryPv(category)}</td>;
  return (
    <td>
      <CategoryPvInputs
        name={category.name}
        fixedCost={edit.text.fixedCost}
        profit={edit.text.profit}
        onFixedCostChange={(value) => edit.setText('fixedCost', value)}
        onProfitChange={(value) => edit.setText('profit', value)}
      />
    </td>
  );
}

function CategoryRow(props: CategoryRowProps) {
  const { category, all, products, context } = props;
  const edit = useCategoryEdit(props);
  return (
    <tr data-inactive={!category.active}>
      <CategoryNameCell edit={edit} category={category} />
      <CategoryPvCell edit={edit} category={category} />
      <td>
        <AddonCategorySelect
          category={category}
          all={all}
          products={products}
          context={context}
        />
      </td>
      <td>
        <ChoiceCell
          category={category}
          all={all}
          products={products}
          context={context}
        />
      </td>
      <td>
        <MoveButtons
          name={category.name}
          busy={edit.busy}
          onUp={edit.move(-1)}
          onDown={edit.move(1)}
        />
      </td>
      <td className="row-actions">
        <EntryActions
          name={category.name}
          editing={edit.editing}
          active={category.active}
          busy={edit.busy}
          onEdit={edit.startEditing}
          onSave={() => void edit.save()}
          onCancel={edit.cancel}
          onToggleActive={() => void edit.toggleActive()}
        />
      </td>
    </tr>
  );
}

interface NewCategoryFormProps {
  context: RowContext;
  create(input: CategoryInput): Promise<unknown>;
}

function NewCategoryForm({ context, create }: NewCategoryFormProps) {
  const nameRef = useRef<HTMLInputElement>(null);
  const form = useNewCategory(context, create, () => nameRef.current?.focus());
  return (
    <NewEntryForm
      title="Nova categoria"
      submitLabel="Adicionar categoria"
      busy={form.busy}
      onSubmit={() => void form.submit()}
    >
      <TextField
        label="Nome da categoria"
        ref={nameRef}
        value={form.text.name}
        onChange={(value) => form.setText('name', value)}
      />
      <TextField
        label="Custo fixo %"
        inputMode="decimal"
        value={form.text.fixedCost}
        onChange={(value) => form.setText('fixedCost', value)}
      />
      <TextField
        label="Lucro desejado %"
        inputMode="decimal"
        value={form.text.profit}
        onChange={(value) => form.setText('profit', value)}
      />
    </NewEntryForm>
  );
}

/**
 * Categorias do cardápio (pedido do usuário, 2026-10-09: "Combos", "Porções"): criar, ordenar
 * e desativar.
 */
export function CategoriesTab({ products }: { products: ProductApi }) {
  const list = useCatalogList(products.listCategories);
  const all = list.items ?? [];
  const row = (category: ProductCategory, context: RowContext) => (
    <CategoryRow
      key={category.id}
      category={category}
      all={all}
      products={products}
      context={context}
    />
  );
  return (
    <CatalogTab
      noun="categorias"
      hint="A ordem vale para o quadro do Cardápio e para a Análise. Desativar tira a categoria da ficha do item e dos filtros, sem desativar os itens dela. Adicionais: de qual categoria o caixa oferece os adicionais dos itens (Tradicional → Adicionais; Açaí → Adicionais do açaí). Escolha obrigatória: o caixa pergunta 1 item dessa categoria ao lançar e não salva sem ele (Artesanal → Pão); na categoria da escolha, a ordem das opções é a das teclas 1, 2, 3."
      list={list}
      labelOf={(category) => category.name}
      columns={
        <>
          <th>Categoria</th>
          <th>PV sugerido</th>
          <th>Adicionais</th>
          <th>Escolha obrigatória</th>
          <th>Ordem</th>
          <th />
        </>
      }
      newLabel="Nova categoria"
      renderForm={(context) => (
        <NewCategoryForm context={context} create={products.createCategory} />
      )}
      renderRow={row}
      // A tabela segue a ordem do cardápio, não a alfabética do CatalogTab.
      order={inMenuOrder}
      tableClassName="category-table"
    />
  );
}
