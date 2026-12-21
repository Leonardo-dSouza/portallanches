// Entrada de uma ferramenta refeita pelo clique (Etapa 1.5, seção 6): a entrada gravada no passo de origem com
// o período ou os produtos da opção. O zod da ferramenta valida o resultado de novo; aqui não há conferência.

import type { ItemKind } from '../contracts/answer-parts.js';

/** Ferramentas em que a sugestão clicada é um insumo (uma por vez: `insumoId`). */
const SUPPLY_TOOLS: ReadonlySet<string> = new Set([
  'get_stock_status',
  'get_supply_prices',
  'get_supply_consumption',
  'forecast_supply_order',
]);

/** O que o clique muda: as datas (botão de período ou "Outro período…") ou os produtos ("Incluir …"). */
export type RefineChoice =
  | { kind: 'period'; period: { de: string; ate: string } }
  | { kind: 'include'; productIds: number[]; itemKind?: ItemKind };

type IncludeChoice = Extract<RefineChoice, { kind: 'include' }>;

/** Entrada gravada no passo é JSON: só objeto vira entrada de ferramenta. */
export const isToolInput = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A série por mês recebe meses (AAAA-MM), não datas; o intervalo do botão já começa no dia 1. */
function monthlyInput(
  stored: Record<string, unknown>,
  period: { de: string; ate: string },
): Record<string, unknown> {
  const { deMes: _from, ateMes: _to, desdeOInicio: _all, ...rest } = stored;
  return {
    ...rest,
    deMes: period.de.slice(0, 7),
    ateMes: period.ate.slice(0, 7),
  };
}

/** A busca do dono fica na entrada: com o id junto, o cartão novo oferece "Lembrar que …". */
function includedInput(
  tool: string,
  stored: Record<string, unknown>,
  { itemKind = 'PRODUCT', productIds }: IncludeChoice,
): Record<string, unknown> | null {
  if (itemKind === 'SUPPLY') {
    if (!SUPPLY_TOOLS.has(tool)) return null;
    return { ...stored, insumoId: productIds[0] };
  }
  if (tool !== 'get_product_sales') return null;
  return { ...stored, produtoIds: productIds };
}

/**
 * Entrada nova para refazer a ferramenta, ou `null` quando a opção não serve para ela (produto fora das
 * vendas por produto, insumo fora das ferramentas de insumo) ou a entrada gravada não é um objeto.
 *
 * @example refinedToolInput('get_product_sales', { busca: 'coca' }, { kind: 'include', productIds: [1, 9] }) // { busca: 'coca', produtoIds: [1, 9] }
 */
export function refinedToolInput(
  tool: string,
  stored: unknown,
  choice: RefineChoice,
): Record<string, unknown> | null {
  if (!isToolInput(stored)) return null;
  if (choice.kind === 'include') return includedInput(tool, stored, choice);
  if (tool === 'get_sales_by_month') return monthlyInput(stored, choice.period);
  return { ...stored, periodo: choice.period };
}
