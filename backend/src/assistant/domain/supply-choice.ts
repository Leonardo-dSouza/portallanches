import {
  searchItems,
  type ItemAlias,
  type SearchableItem,
} from './item-search.js';

const SIZE = /\d(?:l|ml|kg|g)(?![a-z\d])/i;

/** "2 l", "2 litros" e "2L" são o mesmo tamanho: sem isto o número e a letra viram palavras soltas. */
const glueSizes = (text: string): string =>
  text
    .replace(/(\d)\s*(?:litros?|lts?|l)(?![\p{L}\d])/giu, '$1l')
    .replace(/(\d)\s+(ml|kg|g)(?![\p{L}\d])/giu, '$1$2');

/**
 * O insumo certo, quando dá para ter certeza, ou os que combinam.
 *
 * @example supplyChoice('coca 2 l', supplies) // { chosen: 7, options: [7] }
 * @example supplyChoice('pão', supplies) // { chosen: null, options: [10, 11] }
 */
export function supplyChoice(
  text: string,
  supplies: readonly SearchableItem[],
  aliases: readonly ItemAlias[] = [],
): { chosen: number | null; options: number[] } {
  const query = glueSizes(text);
  const items = supplies.map((item) => ({
    ...item,
    name: glueSizes(item.name),
  }));
  const { tier, matches } = searchItems(query, items, aliases);
  const options = matches.map(({ id }) => id);
  const isNamed = tier === 'exact' || tier === 'alias';
  const isSized = tier === 'words' && SIZE.test(query);
  const isSure = options.length === 1 && (isNamed || isSized);
  return { chosen: isSure ? options[0] : null, options };
}
