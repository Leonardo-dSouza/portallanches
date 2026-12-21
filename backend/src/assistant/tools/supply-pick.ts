import type { ItemRef } from '../contracts/answer-parts.js';
import { ToolInputError } from '../contracts/tool-input-error.js';
import { searchItems } from '../domain/item-search.js';
import type { SupplyItem } from './tool-reads.js';

/** As ferramentas de insumo respondem por até 10 achados ("quanto pão pedir?" = os 5 pães numa tabela). */
export const MAX_SUPPLIES_FOUND = 10;

/** Como o dono falou ("pão") ou o id que uma ferramenta de insumo devolveu. */
export type SupplyTarget = { busca?: string; insumoId?: number };

export type SupplyPick = {
  found: SupplyItem[];
  /** Casaram só pelo começo da palavra, ou passaram dos 10. */
  leftOut: ItemRef[];
  suggestions: ItemRef[];
};

/** Saída das ferramentas de insumo quando a busca não acha nada. */
export type SupplyNotFound = {
  found: false;
  busca: string;
  suggestions: ItemRef[];
};

const refOf = ({ id, name, category, active }: ItemRef): ItemRef => ({
  id,
  name,
  category,
  active,
});

function requireSupplyItem(
  catalog: readonly SupplyItem[],
  insumoId: number,
): SupplyItem {
  const supply = catalog.find((item) => item.id === insumoId);
  if (supply) return supply;
  throw new ToolInputError(
    `Insumo ${insumoId} não existe: esperado um insumoId devolvido por uma ferramenta de insumo`,
  );
}

/**
 * Insumos da pergunta pela análise de nomes (ou pelo id); `null` quando não veio nem busca nem id.
 *
 * @example pickSupplies({ busca: 'pão' }, catalog)?.found.length // 5
 */
export function pickSupplies(
  target: SupplyTarget,
  catalog: readonly SupplyItem[],
): SupplyPick | null {
  if (target.insumoId !== undefined) {
    const found = [requireSupplyItem(catalog, target.insumoId)];
    return { found, leftOut: [], suggestions: [] };
  }
  if (target.busca === undefined) return null;
  const result = searchItems(target.busca, catalog);
  const byId = new Map(catalog.map((item) => [item.id, item]));
  const matches = result.matches.flatMap((item) => byId.get(item.id) ?? []);
  const extra = matches.slice(MAX_SUPPLIES_FOUND);
  return {
    found: matches.slice(0, MAX_SUPPLIES_FOUND),
    leftOut: [...result.leftOut, ...extra].map(refOf),
    suggestions: result.suggestions.map(refOf),
  };
}

/**
 * Para as ferramentas que precisam de um insumo (previsão, consumo): sem busca nem id é erro com o que veio.
 *
 * @example requirePick({ insumoId: 10 }, catalog).found[0].name // 'Pão de hambúrguer'
 */
export function requirePick(
  target: SupplyTarget,
  catalog: readonly SupplyItem[],
): SupplyPick {
  const picked = pickSupplies(target, catalog);
  if (picked) return picked;
  throw new ToolInputError(
    `Entrada ${JSON.stringify(target)} sem busca nem insumoId: esperado { busca } ou { insumoId }`,
  );
}

/**
 * Saída "não achei" com as sugestões ("quis dizer…?").
 *
 * @example notFound({ busca: 'nutella' }, picked) // { found: false, busca: 'nutella', suggestions: [] }
 */
export function notFound(
  target: SupplyTarget,
  picked: SupplyPick,
): SupplyNotFound {
  return {
    found: false,
    busca: target.busca ?? '',
    suggestions: picked.suggestions,
  };
}
