import { COMMANDS, type CommandEntry } from './command-glossary.js';
import { isOneTypoAway } from './one-typo.js';

/** O comando que abre a mensagem e o que vem depois da palavra dele. */
export interface CommandOpening {
  entry: CommandEntry;
  rest: string;
  /** Falso: a palavra tem um erro de digitação. */
  isExact: boolean;
}

/** "no item", "do", "os itens": só enche a frase quando vem antes do número. */
const ITEM_FILLER = /^(?:(?:[nd]?[oa]s?)\s+)?(?:ite(?:m|ns)\s+)?(?=\d)/;

const tidied = (text: string): string =>
  text
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[\s.!]+$/, '')
    .trim()
    .replace(/^(\p{L}+)(?=\d)/u, '$1 ');

function opening(
  entry: CommandEntry,
  after: string,
  isExact: boolean,
): CommandOpening {
  const rest = after.trim();
  return {
    entry,
    rest: entry.aboutItems ? rest.replace(ITEM_FILLER, '') : rest,
    isExact,
  };
}

/** O erro pode ser o próprio espaço ("semestoque"), então cada espaço da mensagem pode ser o fim da palavra. */
function misspelled(typed: string, entry: CommandEntry): CommandOpening[] {
  const ends = [...typed.matchAll(/ |$/g)].map(({ index }) => index);
  const end = ends.find((at) => isOneTypoAway(typed.slice(0, at), entry.word));
  return end === undefined ? [] : [opening(entry, typed.slice(end), false)];
}

/**
 * Os comandos que podem abrir a mensagem: o exato, ou os que ficam a uma letra do que foi escrito. Vazio se nenhum.
 *
 * @example openingsOf('descknto no item 11 1,60')[0].rest // '11 1,60'
 */
export function openingsOf(text: string): CommandOpening[] {
  const typed = tidied(text);
  const entry = COMMANDS.find(
    ({ word }) => typed === word || typed.startsWith(`${word} `),
  );
  if (entry) return [opening(entry, typed.slice(entry.word.length), true)];
  return COMMANDS.flatMap((candidate) => misspelled(typed, candidate));
}
