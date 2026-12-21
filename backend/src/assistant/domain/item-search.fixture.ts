import type { SearchableItem } from './item-search.js';

// Catálogo sintético parecido com o de uma lanchonete (nomes genéricos, nada copiado do banco): cobre os casos
// das 53 buscas reais de 2026-12-20 que o spec da Etapa 1.5 tabela (coca × Doce Cocada, X Salada em duas
// categorias, combos, Ovomaltine, pães, categorias e sugestões).
const rows: [number, string, string, boolean?][] = [
  [1, 'Coca-Cola Lata', 'Refrigerantes'],
  [2, 'Coca-Cola Zero Lata', 'Refrigerantes'],
  [3, 'Coca-Cola 600ml', 'Refrigerantes'],
  [4, 'Coca-Cola 1L', 'Refrigerantes'],
  [5, 'Coca-Cola 2L', 'Refrigerantes'],
  [6, 'Coca-Cola 200ml', 'Refrigerantes', false],
  [7, 'Guaraná Lata', 'Refrigerantes'],
  [8, 'Água com Gás', 'Refrigerantes'],
  [9, 'Doce Cocada', 'Doces'],
  [10, 'X Salada', 'Tradicional'],
  [11, 'X Salada', 'Artesanal'],
  [12, 'Combo 01 X Salada', 'Combos'],
  [13, 'Combo 02 X Salada Duplo', 'Combos'],
  [14, 'Combo 03 X Salada', 'Combos'],
  [15, 'X Bacon', 'Tradicional'],
  [16, 'Hot Dog', 'Tradicional'],
  [17, 'Add Ovo', 'Adicionais'],
  [18, 'Ovomaltine', 'Adicionais'],
  [19, 'Açaí 500ml', 'Açaí'],
  [20, 'Heineken Long Neck', 'Cervejas'],
  [21, 'Pilsen Lata', 'Cervejas'],
  [22, 'Porção de Calabresa', 'Porções'],
  [23, 'Batata Frita', 'Porções'],
  [24, 'Leite em Pó', 'Laticínios'],
  [25, 'Leite Condensado', 'Laticínios'],
  [26, 'Pão de Hambúrguer', 'Padaria'],
  [27, 'Pão Brioche', 'Padaria'],
  [28, 'Pão de Hot Dog', 'Padaria'],
  [29, 'Pão Francês', 'Padaria'],
  [30, 'Pão Australiano', 'Padaria'],
];

export const SEARCH_CATALOG: SearchableItem[] = rows.map(
  ([id, name, category, active]) => ({
    id,
    name,
    category,
    active: active ?? true,
  }),
);

/** Item do catálogo pelo nome (o primeiro, quando repete); lança se o nome não existe. */
export function catalogItem(name: string): SearchableItem {
  const item = SEARCH_CATALOG.find((entry) => entry.name === name);
  if (!item) throw new Error(`Item "${name}" fora do catálogo de teste`);
  return item;
}
