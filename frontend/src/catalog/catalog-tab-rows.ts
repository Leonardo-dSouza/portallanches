import { sortByLabel } from './catalog-values';

/** Como o cadastro filtra e ordena a tabela (as props opcionais do CatalogTab). */
export interface CatalogRowsView<T> {
  labelOf(item: T): string;
  /** Filtro extra depois do de inativos (ex.: busca e seção). */
  narrow?(items: T[]): T[];
  /** Ordem da tabela; padrão: alfabética pelo rótulo. */
  order?(items: T[]): T[];
}

/**
 * As linhas de um cadastro: `shown` tira os inativos (a não ser com "Mostrar inativos") e vai
 * para a faixa de filtros; `visible` passa pelo filtro extra e pela ordem e vai para a tabela.
 *
 * @example catalogRows(zones, false, { labelOf: (z) => z.name }).visible // ativos, de A a Z
 */
export function catalogRows<T extends { active: boolean }>(
  items: T[],
  showInactive: boolean,
  view: CatalogRowsView<T>,
): { shown: T[]; visible: T[] } {
  const narrow = view.narrow ?? ((list: T[]) => list);
  const order = view.order ?? ((list: T[]) => sortByLabel(list, view.labelOf));
  const shown = items.filter((item) => item.active || showInactive);
  return { shown, visible: order(narrow(shown)) };
}
